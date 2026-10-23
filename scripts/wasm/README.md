# Browser SAT assets

The application loads the checked-in factories and WASM assets from its own versioned static build. The browser runs no build tool or external SAT service. The solver and independent LRAT checker have separate pinned sources and instances; a native UNSAT status alone supplies no certified bound.

Rebuild on Linux x86_64 with existing Python 3.12+, Node and an explicit persistent task cache:

```sh
python3 scripts/wasm/provision.py /path/to/task-local-cache
python3 scripts/wasm/build.py --cache /path/to/task-local-cache --build /path/to/build-output
```

Provisioning downloads only the fixed official portable compiler archive. Configuration and compiler caches stay in the supplied directory; no global installation or shell activation is used. The build authenticates extracted compiler and solver trees against their pinned archives before execution. `pins.json` fixes the input archives, independent checker source and limits; the generated manifest records executable hashes, options, licenses and output hashes. Fixed build metadata and path maps keep the binary independent of build time and local directory names.

The two imported memories each have a 128 MiB maximum. Fresh native instances use zeroed storage from the same two arenas, so delayed garbage collection cannot multiply linear memories. The upstream DIMACS reader reserves the complete original-clause ID range before any early derivation; solver and checker read the same bounded canonical bytes. Native proof writes reserve the host buffer before copying; external proof views also have a bounded, accounted backing buffer. Generated notices are emitted as hashed assets alongside the runtime. Every emitted file must fit the 1.9 MB hosting bound. Asset-size, proof-validation and browser lifetime checks remain required after rebuilding.
