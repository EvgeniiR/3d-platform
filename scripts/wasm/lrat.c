#define _GNU_SOURCE
#include <errno.h>
#include <stdio.h>
#include <string.h>
#include <emscripten.h>

// Two immutable, bounded host buffers are exposed as read-only streams. No
// additional MEMFS copies are made, and no checker-selected path is opened.
EM_JS(int, p0_input_read,
      (int input, char *target, int length, int offset), {
  return Module['inputRead'](input, target, length, offset);
});

struct P0Input { int kind; int offset; };
static struct P0Input p0_inputs[2];

static ssize_t p0_read_input(void *cookie, char *target, size_t length) {
  struct P0Input *input = cookie;
  if (length > 0x7fffffff) return -1;
  const int read = p0_input_read(input->kind, target, (int) length,
                               input->offset);
  if (read < 0 || (size_t) read > length) return -1;
  input->offset += read;
  return read;
}

static FILE *p0_open_input(const char *path, const char *mode) {
  int kind;
  if (!strcmp(path, "/input.cnf")) kind = 0;
  else if (!strcmp(path, "/proof.lrat")) kind = 1;
  else { errno = ENOENT; return NULL; }
  if (strcmp(mode, "r")) { errno = EACCES; return NULL; }
  p0_inputs[kind] = (struct P0Input) {kind, 0};
  cookie_io_functions_t io = {0};
  io.read = p0_read_input;
  return fopencookie(&p0_inputs[kind], "r", io);
}

// The independently maintained checker itself is unmodified and hash-pinned.
// Only its fixed input streams and entry point are adapted to the browser.
#define fopen p0_open_input
#define main lrat_trim_main
#include "lrat-trim.c"
#undef main
#undef fopen

int p0_check(void) {
  char program[] = "lrat-trim";
  char cnf[] = "/input.cnf";
  char proof[] = "/proof.lrat";
  char forward[] = "--forward";
  char *args[] = {program, cnf, proof, forward, NULL};
  // With both exact inputs, checking is on. Exit 20 means a checked empty
  // clause; exit 0, an error or a trap supplies no UNSAT certificate.
  return lrat_trim_main(4, args);
}
