# Changelog

All notable changes to this extension are documented in this file.

## [1.5.0] - 2026-12-18

### Added

- Debug panel settings, accessible from the panel's **Settings** button and
  applied live:
  - integer register values in hexadecimal, decimal, or both;
  - ABI names, register numbers, or both;
  - register order by number or ABI usage groups;
  - floating-point register raw bits, interpreted value, or both;
  - toggles for the floating-point registers, current instruction, register
    labels, changed-value highlighting, and memory section;
  - initial memory display options: hexadecimal addresses and values, ASCII,
    and default memory segment.

### Fixed

- Dynamic register labels now become active only after their defining line has
  been executed, rather than appearing as soon as the debugger reaches that
  line.

## [1.4.0] - 2026

### Added

- **Memory** section in the debug panel, inspired by RARS's **Data Segment**
  window: address and 32-bit word table (little-endian) with an address column
  and four value columns;
- Memory category selector: `.data`, `.extern`, `heap`, `gp`, `sp`, `.text`,
  `MMIO` — for `gp` and `sp`, the view is anchored on the register's current
  value (the most recently pushed value appears on the first row);
- Display options via checkboxes: hexadecimal addresses, hexadecimal values,
  ASCII (four characters per cell);
- Memory tracking throughout execution: reading remains possible during
  continuous execution on the bridge side (without exchanging a memory
  instance), with periodic panel refreshes and scroll position preservation;
- Integer and floating-point registers displayed side by side when the panel
  is widened;
- **Memory** section open by default.

## [1.3.5] - 2025

### Fixed

- Floating-point register display in the debug panel: for doubles, the raw
  64-bit value exceeded JSON number precision (beyond 2^53), and round values
  (2.0, 0.5...) displayed as 0. The bridge now sends each floating-point
  register's raw bits in hexadecimal (8 digits for a float, 16 for a double)
  and the interpreted value, which the panel displays directly.

## [1.3.2] - 2025

Republished version 1.3.1 (the number was permanently reserved on Open VSX
after deletion): no functional changes, identical content to 1.3.1.

## [1.3.1] - 2025

### Fixed

- Repository URL in `package.json` (now points to the current GitHub
  repository).

## [1.3.0] - 2025

### Added

- This `CHANGELOG.md`, which now documents all notable extension changes by
  version;
- Issue reporting: when an execution error occurs, a message with a button
  opens a new GitHub issue directly (URL also set in the `bugs` field of
  `package.json` and in the README).

## [1.2.2]

### Changed

- Removed the graphical interface button;
- Fixes to the debug bridge and panel.

## [1.2.1]

### Fixed

- Miscellaneous fixes.

## [1.2.0]

### Added

- Execution and debugging through the Java bridge
  (`resources/bridge/RarsBridge.java`);
- RISC-V instruction autocompletion with ghost-text arguments;
- Dynamic register labels through comments (`# t0="compteur"`);
- `# @pause` tag to mark a pause in execution.

## [1.1.0]

### Changed

- Closing the debug panel ends the session.

## [1.0.0]

### Added

- First release: execution of the active `.asm` file with RARS from VSCodium,
  debug controls (Launch/Stop, Continue/Pause, Step), breakpoints, and captured
  program output.
