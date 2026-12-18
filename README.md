# RARS for VSCodium

VSCodium extension that runs RISC-V assembly programs with RARS.

## Report a bug or suggest an enhancement

Found a bug, a crash, or unexpected behavior? Or do you have an idea for an
improvement? [Open a GitHub issue to report a bug or suggest an
enhancement](https://github.com/Loyam1/rars-vscodium-created-by-Vibe-from-mistral/issues/new).

For bugs, if possible include the extension version, your `rars.jar` version,
your operating system, and steps to reproduce the problem. For enhancements,
describe the desired behavior and the use case.

## Status

Execution and debugging of the active `.asm` file:

- **Run active file**: assembles and executes the program through the Java
  bridge; program output appears in the **RARS (execution)** terminal. Input
  for read syscalls (5, 8, 12...) is typed in this terminal, and Ctrl+C stops
  execution;
- integer and floating-point registers are displayed in a webview panel, with
  changed values highlighted;
- instruction-by-instruction stepping, continue, pause, stop, and backward
  stepping (RARS history);
- breakpoints can be toggled with the mouse, with a marker in the gutter;
- program output (stdout/stderr) is captured in the terminal and the **RARS**
  output channel;
- the current line is highlighted in the editor;
- RISC-V instruction autocompletion: only the command is inserted, expected
  arguments appear as ghost text until written, and hovering a command shows
  its purpose and arguments;
- dynamic register labels: a comment such as `li t0,0 # t0="compteur"` attaches
  **compteur** to `t0` during debugging. The label becomes active after its
  line has executed, updates on every step (forward and backward), and appears
  on hover in the editor and panel. Floating-point registers are supported
  (`ft0`, `fs3`, `fa2`, or `f0`-`f31`). After execution ends, the last
  assignment of each register remains active on hover;
- `# @pause` tag: a comment containing `@pause` (one or more lines) pauses
  execution when reached, with an amber marker in the gutter. The panel displays
  **pause (@pause tag)**. The tag is applied during assembly, so run it again
  with **Launch** or F5 after editing;
- memory panel inspired by RARS's **Data Segment** window: 32-bit words in
  little-endian format, category selector (`.data`, `.extern`, `heap`, `gp`,
  `sp`, `.text`, `MMIO`), hexadecimal address/value options, ASCII display,
  and live updates during execution.

Debugging works through a Java bridge (`resources/bridge/RarsBridge.java`)
that drives the `rars.jar` API directly (`RISCVprogram` assembler and
`Simulator` simulator): nothing depends on automation of the RARS window. The
bridge runs in Java's single-file source launcher mode, so it is compiled at
execution time by the JVM and no `.class` files need to be maintained.

## Prerequisites

- Java 11 or later (the bridge uses the Java source launcher);
- Node.js and npm (only to compile the extension);
- an `rars.jar` file (tested with RARS 1.6).

In VSCodium settings, configure:

- `rarsVscodium.jarPath`: absolute path or workspace-relative path to
  `rars.jar`. To test with the neighboring project:
  `../calculatrice-risc-V/rars1_6.jar`;
- `rarsVscodium.javaPath`: Java executable (default `java`).

## Debug panel settings

The **Settings** button in the debug panel opens the filtered `rarsVscodium.debug`
settings. Changes are applied live:

- `registerValueFormat`: integer values in hexadecimal, decimal, or both;
- `registerNumbering`: ABI names, register numbers, or both;
- `registerOrder`: register order by number (`x0` to `x31`) or ABI usage groups;
- `fpValueFormat`: floating-point raw bits, interpreted value, or both;
- `showFloatingPoint`, `showCurrentInstruction`, `showRegisterLabels`,
  `highlightChanged`, and `showMemory`: section and information visibility;
- `memoryHexAddresses`, `memoryHexValues`, `memoryShowAscii`, and
  `memoryDefaultSegment`: initial memory panel display options.

## Commands

- `RARS: Executer le fichier actif`
- `RARS: Choisir le fichier JAR`
- `RARS: Deboguer le fichier actif` — assembles and opens the debug panel
- `RARS: Pas a pas (instruction suivante)` — F10
- `RARS: Continuer l'execution` — F5 (shortcuts are active only during a debug
  session)
- `RARS: Pause`
- `RARS: Arreter la session de debogage` — Shift+F5
- `RARS: Basculer un point d'arret sur cette ligne` — right-click in the editor

Known limitation: a breakpoint set on the initial instruction triggers only
after the first instruction (the RARS simulator checks breakpoints after each
instruction).

## Development

```powershell
npm install
npm run compile
```

Then open this folder in VSCodium and press F5 to launch an extension
development host.

Quick bridge test outside VSCodium (from the extension folder):

```bash
printf 'AS <absolute path to file.asm>\nBP 5 1\nCONT\nSTEP\nCONT\nQUIT\n' | \
  java -cp <path to rars.jar> resources/bridge/RarsBridge.java
```

Each event is a JSON line on stdout: `assembleOk`, `assembleErrors`,
`breakpoints`, `stopped` (registers, PC, current line), `output`, `error`.
