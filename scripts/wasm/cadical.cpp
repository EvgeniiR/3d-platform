#define _GNU_SOURCE
#include <cerrno>
#include <cstdio>
#include <emscripten.h>
#include "cadical.hpp"

// The proof stream never grows a native file. The host reserves its byte cap
// before copying a write, including writes caused by close_proof_trace.
EM_JS(int, p0_proof_write, (const char *bytes, int length), {
  return Module['proofWrite'](bytes, length) ? 1 : 0;
});
EM_JS(int, p0_cnf_read, (char *target, int length, int offset), {
  return Module['cnfRead'](target, length, offset);
});

namespace {
CaDiCaL::Solver *solver;
FILE *proof;
bool failed_write;
bool traced;
bool solved;
bool loaded;
int expected_variables;
int read_offset;
int last_result;
double deadline;

struct Deadline final : CaDiCaL::Terminator {
  bool terminate() override {
    return failed_write || emscripten_get_now() >= deadline;
  }
} terminator;

ssize_t write_proof(void *, const char *bytes, size_t length) {
  if (failed_write || length > 0x7fffffff ||
      !p0_proof_write(bytes, static_cast<int>(length))) {
    failed_write = true;
    if (solver) solver->terminate();
    errno = EFBIG;
    return -1;
  }
  return static_cast<ssize_t>(length);
}

ssize_t read_cnf(void *, char *target, size_t length) {
  if (length > 0x7fffffff) return -1;
  const int read = p0_cnf_read(target, static_cast<int>(length), read_offset);
  if (read < 0 || static_cast<size_t>(read) > length) return -1;
  read_offset += read;
  return read;
}
} // namespace

extern "C" {
int p0_init(int variables, double end) {
  if (solver || variables < 0 || variables > 100000) return 0;
  deadline = end;
  expected_variables = variables;
  solver = new CaDiCaL::Solver;
  // This wrapper deliberately supports one fixed formula and no assumptions.
#ifndef QUIET
  if (!solver->set("quiet", 1)) return 0;
#endif
  if (!solver->set("lrat", 1) || !solver->set("binary", 1) ||
      !solver->set("checkproof", 0)) return 0;
  cookie_io_functions_t io = {};
  io.write = write_proof;
  proof = fopencookie(nullptr, "w", io);
  if (!proof || !solver->trace_proof(proof, "proof.lrat")) return 0;
  traced = true;
  // Stay CONFIGURING until the complete fixed formula is read below.
  solver->connect_terminator(&terminator);
  return 1;
}

int p0_load() {
  if (!solver || !traced || loaded) return 0;
  cookie_io_functions_t io = {};
  io.read = read_cnf;
  FILE *input = fopencookie(nullptr, "r", io);
  if (!input) return 0;
  int variables = 0;
  // The upstream parser reserves every original clause ID from the header
  // before an early derivation can consume an ID. This keeps the trace aligned
  // with the complete fixed CNF consumed by the independent checker.
  const char *error = solver->read_dimacs(input, "input.cnf", variables, 2);
  const bool failed_read = ferror(input);
  const int closed = fclose(input);
  loaded = !error && !failed_read && !closed && !failed_write &&
           variables == expected_variables;
  return loaded;
}

int p0_solve(int conflicts, int decisions, double end) {
  if (!solver || !loaded || conflicts <= 0 || decisions <= 0) return -1;
  deadline = end;
  // CaDiCaL resets limits after every solve. The C++ bool return is checked;
  // the upstream C wrapper discards that result.
  if (!solver->limit("conflicts", conflicts) ||
      !solver->limit("decisions", decisions)) return -1;
  last_result = solver->solve();
  solved = true;
  return last_result;
}

int p0_value(int variable) {
  if (!solver || last_result != 10) return 0;
  const int value = solver->val(variable);
  return value ? value : variable; // A reserved unused variable is free.
}

int p0_finish() {
  if (!solver || !proof || !traced) return 0;
  if (solved && (last_result == 0 || last_result == 10 || last_result == 20))
    solver->conclude();
  solver->close_proof_trace();
  traced = false;
  const bool error = ferror(proof);
  const int closed = fclose(proof);
  proof = nullptr;
  return !failed_write && !error && !closed;
}

void p0_release() {
  if (solver) {
    if (traced) solver->close_proof_trace();
    traced = false;
    delete solver;
    solver = nullptr;
  }
  if (proof) fclose(proof);
  proof = nullptr;
}
}
