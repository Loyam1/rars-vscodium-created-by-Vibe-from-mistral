import * as vscode from "vscode";
import { FpRegister } from "./rarsBridge";

interface PanelMessage {
  command: "launch" | "continue" | "pause" | "stop" | "step" | "back" | "input" | "openLine" | "speed" | "mem" | "settings";
  text?: string;
  line?: number;
  index?: number;
  /** Lecture memoire demandee par le panneau (adresse hexadecimale). */
  address?: number;
  length?: number;
}

/** Options d'affichage du panneau, lues dans les parametres « rarsVscodium.debug.* ». */
export interface DebugDisplaySettings {
  /** Format des valeurs des registres entiers. */
  registerValueFormat: "both" | "hex" | "decimal";
  /** Noms affiches pour les registres entiers : « t0 (x5) », « t0 » ou « x5 ». */
  registerNumbering: "both" | "abi" | "x";
  /** Ordre des registres entiers : numeros x0-x31 ou groupes t puis a puis s. */
  registerOrder: "xNumber" | "abiGroups";
  /** Format des registres flottants : bits + valeur, bits seuls ou valeur seule. */
  fpValueFormat: "both" | "bits" | "value";
  /** Affichage des sections et options du panneau. */
  showFloatingPoint: boolean;
  showCurrentInstruction: boolean;
  showRegisterLabels: boolean;
  highlightChanged: boolean;
  showMemory: boolean;
  /** Valeurs initiales des options de la section Memoire. */
  memoryHexAddresses: boolean;
  memoryHexValues: boolean;
  memoryShowAscii: boolean;
  memoryDefaultSegment: string;
}

const DISPLAY_CONFIG_SECTION = "rarsVscodium.debug";

function readDisplaySettings(): DebugDisplaySettings {
  const c = vscode.workspace.getConfiguration(DISPLAY_CONFIG_SECTION);
  return {
    registerValueFormat: c.get<DebugDisplaySettings["registerValueFormat"]>("registerValueFormat", "both"),
    registerNumbering: c.get<DebugDisplaySettings["registerNumbering"]>("registerNumbering", "both"),
    registerOrder: c.get<DebugDisplaySettings["registerOrder"]>("registerOrder", "xNumber"),
    fpValueFormat: c.get<DebugDisplaySettings["fpValueFormat"]>("fpValueFormat", "both"),
    showFloatingPoint: c.get("showFloatingPoint", true),
    showCurrentInstruction: c.get("showCurrentInstruction", true),
    showRegisterLabels: c.get("showRegisterLabels", true),
    highlightChanged: c.get("highlightChanged", true),
    showMemory: c.get("showMemory", true),
    memoryHexAddresses: c.get("memoryHexAddresses", false),
    memoryHexValues: c.get("memoryHexValues", false),
    memoryShowAscii: c.get("memoryShowAscii", false),
    memoryDefaultSegment: c.get("memoryDefaultSegment", "data")
  };
}

/**
 * Panneau webview « RARS : registres et execution ».
 * Affiche les registres (hexadecimal + decimal, flottants decodees), l'instruction
 * courante et expose les boutons d'execution (continuer / pas-a-pas / pause /
 * arreter). Les E/S de texte du programme passent par le terminal
 * « RARS (console) » (voir RarsConsole), comme pour « Executer le fichier actif ».
 */
export class RarsDebugPanel implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;
  private lastRegisters: Record<string, number | FpRegister> = {};
  private lastStatus = "";
  private displaySettings = readDisplaySettings();
  private configDisposable: vscode.Disposable | undefined;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly send: (message: PanelMessage) => void,
    private readonly onClose?: () => void
  ) {}

  show(): void {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.Beside);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "rarsVscodium.debug",
      "RARS — registres et execution",
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true
      }
    );
    this.panel = panel;
    panel.webview.html = this.html(panel.webview);
    // Les changements de parametres « rarsVscodium.debug.* » sont appliques en
    // direct : le webview re-rend les registres et la memoire a la reception.
    this.configDisposable = vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration(DISPLAY_CONFIG_SECTION)) {
        this.displaySettings = readDisplaySettings();
        this.postDisplaySettings();
      }
    });
    panel.onDidDispose(() => {
      this.configDisposable?.dispose();
      this.configDisposable = undefined;
      this.panel = undefined;
      this.onClose?.();
    });
    panel.webview.onDidReceiveMessage((m: PanelMessage) => {
      // Bouton « Parametres » : ouvre l'interface des parametres VS Code,
      // filtree sur les reglages d'affichage du panneau.
      if (m.command === "settings") {
        void vscode.commands.executeCommand(
          "workbench.action.openSettings", DISPLAY_CONFIG_SECTION);
        return;
      }
      this.send(m);
      // Ces commandes lancent une execution : l'etat « en cours » (Lancer ->
      // Arreter, Continuer -> Pause) reste affiche jusqu'a l'evenement stopped.
      if (
        m.command === "step" || m.command === "continue" ||
        m.command === "launch" || m.command === "back"
      ) {
        this.postMessage({ type: "state", running: true, status: this.lastStatus });
      }
    });
  }

  /** Passe les boutons en mode "programme en attente" (arrete sur un point). */
  status(text: string): void {
    this.lastStatus = text;
    this.postMessage({ type: "state", running: false, status: text });
  }

  /** Met a jour l'etat « execution en cours » sans changer le texte de statut. */
  setRunning(running: boolean): void {
    this.postMessage({ type: "state", running, status: this.lastStatus });
  }

  /** Etiquettes de registres extraites des commentaires (« t0="compteur" »). */
  setLabels(labels: Record<string, string>): void {
    this.postMessage({ type: "labels", labels });
  }

  /** Position du curseur de vitesse et table des vitesses recues du pont. */
  setSpeed(index: number, table: number[]): void {
    this.postMessage({ type: "speed", index, table });
  }

  /** Contenu memoire lu par le pont (commande MEM), pour la section Memoire. */
  setMemory(base: number, length: number, read: number, data: string): void {
    this.postMessage({ type: "mem", base, length, read, data });
  }

  update(
    event: {
      reason: string;
      pc: number;
      line?: number;
      instruction?: string;
      expanded?: string;
      exitCode?: number;
      terminated?: boolean;
      registers: Record<string, number>;
      fp: Record<string, FpRegister>;
    }
  ): void {
    const previous = this.lastRegisters;
    this.lastRegisters = { ...event.registers, ...event.fp };
    this.postMessage({
      type: "update",
      reason: event.reason,
      pc: event.pc,
      line: event.line,
      instruction: event.instruction,
      expanded: event.expanded,
      exitCode: event.exitCode,
      terminated: event.terminated ?? false,
      registers: event.registers,
      fp: event.fp,
      changed: previous
    });
  }

  /** Positions periodiques des registres pendant l'execution continue. */
  updateRegs(
    registers: Record<string, number>,
    fp: Record<string, FpRegister>,
    waitingInput?: boolean,
    position?: { pc?: number; line?: number; instruction?: string; expanded?: string }
  ): void {
    const previous = this.lastRegisters;
    const next = { ...registers, ...fp };
    const changed: Record<string, number | FpRegister> = {};
    for (const [name, value] of Object.entries(next)) {
      const prev = previous[name];
      if (typeof value === "number") {
        if (prev !== value) {
          changed[name] = typeof prev === "number" ? prev : value;
        }
      } else if (typeof prev !== "object" || prev.bits !== value.bits) {
        changed[name] = typeof prev === "object" ? prev : value;
      }
    }
    this.lastRegisters = next;
    this.postMessage({ type: "regs", registers, fp, changed, waitingInput, ...position });
  }

  private postMessage(message: unknown): void {
    void this.panel?.webview.postMessage(message);
  }

  /** Envoie les options d'affichage courantes au webview (re-rendu immediat). */
  private postDisplaySettings(): void {
    this.postMessage({ type: "display", settings: this.displaySettings });
  }

  dispose(): void {
    this.configDisposable?.dispose();
    this.configDisposable = undefined;
    this.panel?.dispose();
    this.panel = undefined;
  }

  private html(webview: vscode.Webview): string {
    const css = mainStyle();
    const script = webviewScript(JSON.stringify(this.displaySettings));
    const nonce = Math.random().toString(36).slice(2);
    return /* html */ `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<title>RARS</title>
${css}
</head>
<body>
  <div class="toolbar">
    <button id="btn-launch" title="Lancer depuis le debut"></button>
    <button id="btn-cont" title="Continuer l'execution"></button>
    <button id="btn-step" title="Pas a pas (instruction suivante)"></button>
    <button id="btn-back" title="Pas a pas arriere"></button>
    <button id="btn-pause" title="Pause"></button>
    <button id="btn-stop" title="Arreter la session de debogage"></button>
    <button id="btn-settings" title="Parametres d'affichage"></button>
    <span id="status"></span>
  </div>
  <div class="speed">
    <div id="speed-label">Vitesse : maximale (sans interaction)</div>
    <input id="speed-slider" type="range" min="0" max="40" step="1" value="40" aria-label="Vitesse d'execution">
  </div>
  <div id="current" class="current"></div>
  <div class="regs-cols">
    <section>
      <h2>Registres entiers</h2>
      <div id="regs" class="grid"></div>
    </section>
    <section id="fp-section">
      <h2>Registres virgule flottante (bits / valeur)</h2>
      <div id="fp" class="grid"></div>
    </section>
  </div>
  <div id="mem-section" class="mem-section">
    <h2 id="mem-header" class="mem-header">Memoire <span id="mem-arrow" class="mem-arrow"></span></h2>
    <div id="mem-body">
      <div class="mem-controls">
        <select id="mem-segment" aria-label="Categorie de memoire">
          <option value="10010000" selected>.data</option>
          <option value="10000000">.extern</option>
          <option value="10040000">heap</option>
          <option value="gp">gp</option>
          <option value="sp">sp</option>
          <option value="00400000">.text</option>
          <option value="ffff0000">MMIO</option>
        </select>
        <label><input type="checkbox" id="mem-hexaddr"> Adresses hexadecimales</label>
        <label><input type="checkbox" id="mem-hexval"> Valeurs hexadecimales</label>
        <label><input type="checkbox" id="mem-ascii"> ASCII</label>
      </div>
      <div id="mem-scroll" class="mem-scroll">
        <table id="mem" class="mem"></table>
      </div>
    </div>
  </div>
  <p class="hint">Le texte du programme (sortie et reponses aux syscalls de lecture)
  s'affiche dans le terminal « RARS (console) ». Tapez une ligne puis Entree pour
  repondre au programme. Ctrl+C arrete l'execution. Une balise <code># @pause</code>
  en commentaire met l'execution en pause a son passage.</p>
  <script nonce="${nonce}">${script}</script>
</body>
</html>`;
  }
}

function mainStyle(): string {
  return `<style>
  :root { color-scheme: light dark; }
  body { font-family: sans-serif; font-size: 0.85em; margin: 8px; }
  .toolbar { display: flex; gap: 6px; align-items: baseline; margin-bottom: 6px; flex-wrap: wrap; }
  button { padding: 2px 7px; cursor: pointer; display: inline-flex;
    align-items: center; justify-content: center; }
  button svg { width: 16px; height: 16px; }
  #status { flex-basis: 100%; flex-shrink: 0; width: 100%; margin: 0; opacity: 0.8; }
  .speed { margin: 2px 0 8px; }
  #speed-label { text-align: center; margin: 0 0 2px; white-space: nowrap;
    overflow: hidden; text-overflow: ellipsis; }
  #speed-slider { width: 100%; margin: 0; padding: 0; }
  .current { font-family: monospace; white-space: pre-wrap; min-height: 1.5em;
    background: rgba(255, 200, 0, 0.15); border-left: 3px solid rgba(255, 200, 0, 0.8);
    padding: 4px 8px; margin: 4px 0; visibility: hidden; }
  h2 { font-size: 0.9em; margin: 10px 0 4px; }
  .grid { display: grid; grid-template-columns: repeat(2, max-content); gap: 0; }
  /* Trait en pointilles vertical entre les deux colonnes d'une grille : les
     cellules de rang pair forment la colonne de droite (remplissage ligne par
     ligne). Le trait court d'une cellule a l'autre reste continu car les
     cellules se touchent verticalement. */
  .grid > .cell:nth-child(even) { border-left: 1px dotted #fff;
    margin-left: 3px; padding-left: 8px; }
  /* Panneau elargi : les sections (entiers, flottants) sont cote a cote des
     que la place suffit, chacune a la largeur de son contenu (les cellules
     compactes laissent la place aux flottants plus tot). Sinon les flottants
     passent sous les entiers. Un trait plein separe les deux sections. */
  .regs-cols { display: flex; flex-wrap: wrap; gap: 0; }
  .regs-cols > section + section { border-left: 1px solid #fff;
    margin-left: 10px; padding-left: 10px; }
  .mem-header { cursor: pointer; user-select: none; }
  .mem-arrow { opacity: 0.7; }
  .mem-controls { display: flex; gap: 14px; align-items: baseline;
    flex-wrap: wrap; margin-bottom: 4px; }
  .mem-controls label { white-space: nowrap; }
  .mem-scroll { overflow: auto; max-height: 340px;
    border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35)); }
  table.mem { border-collapse: collapse; font-family: monospace;
    font-size: 0.95em; }
  .mem th, .mem td { border: 1px solid rgba(128, 128, 128, 0.25);
    padding: 1px 8px; white-space: nowrap; text-align: right; }
  .mem th { position: sticky; top: 0; z-index: 1;
    background: var(--vscode-editor-background, inherit);
    font-weight: normal; text-align: center; }
  .mem td.addr { opacity: 0.85; }
  .mem td.empty { opacity: 0.35; }
  .cell { font-family: monospace; padding: 1px 4px; white-space: nowrap;
    display: flex; align-items: baseline; gap: 0.75em; }
  .cell.changed { background: rgba(255, 160, 0, 0.25); border-radius: 2px; }
  .name { opacity: 0.7; flex: none; min-width: var(--name-w, 9ch); }
  /* Valeurs juste apres le nom, alignees en colonne : la largeur minimale
     (var --val-w) fixe la colonne, le texte s'aligne a droite sur son dernier
     chiffre. */
  .vals { display: inline-flex; align-items: baseline; gap: 10px; }
  .val { min-width: var(--val-w, 9ch); }
  .dec { opacity: 0.65; }
  .hint { opacity: 0.7; font-size: 0.9em; }
  </style>`;
}

function webviewScript(displayJson: string): string {
  return `
  const vs = acquireVsCodeApi();
  // Options d'affichage lues dans les parametres « rarsVscodium.debug.* » et
  // mises a jour en direct via le message {type:"display"}.
  // Boutons copies de la barre de titre de l'editeur : memes icones codicons,
  // memes commandes, une action fixe par bouton (Lancer, Pas-a-pas, Continuer,
  // Pas-a-pas arriere, Pause, Arreter).
  const ICONS = {
    play: '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M4.74514 3.06414C4.41183 2.87665 4 3.11751 4 3.49993V12.5002C4 12.8826 4.41182 13.1235 4.74512 12.936L12.7454 8.43601C13.0852 8.24486 13.0852 7.75559 12.7454 7.56443L4.74514 3.06414ZM3 3.49993C3 2.35268 4.2355 1.63011 5.23541 2.19257L13.2357 6.69286C14.2551 7.26633 14.2551 8.73415 13.2356 9.30759L5.23537 13.8076C4.23546 14.37 3 13.6474 3 12.5002V3.49993Z"/></svg>',
    stop: '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M12.5 3.5V12.5H3.5V3.5H12.5ZM12.5 2H3.5C2.672 2 2 2.672 2 3.5V12.5C2 13.328 2.672 14 3.5 14H12.5C13.328 14 14 13.328 14 12.5V3.5C14 2.672 13.328 2 12.5 2Z"/></svg>',
    cont: '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M14.578 7.149L7.578 2.186C7.397 2.058 7.198 2 7.003 2C6.484 2 6 2.411 6 3.002V13.003C6 13.594 6.485 14.005 7.004 14.005C7.201 14.005 7.403 13.946 7.585 13.815L14.585 8.777C15.142 8.376 15.139 7.546 14.579 7.15L14.578 7.149ZM7.5 12.027V3.969L13.14 7.968L7.5 12.027ZM3.5 2.75V13.25C3.5 13.664 3.164 14 2.75 14C2.336 14 2 13.664 2 13.25V2.75C2 2.336 2.336 2 2.75 2C3.164 2 3.5 2.336 3.5 2.75Z"/></svg>',
    pause: '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M5.5 2.75V13.25C5.5 13.664 5.164 14 4.75 14C4.336 14 4 13.664 4 13.25V2.75C4 2.336 4.336 2 4.75 2C5.164 2 5.5 2.336 5.5 2.75ZM11.25 2C10.836 2 10.5 2.336 10.5 2.75V13.25C10.5 13.664 10.836 14 11.25 14C11.664 14 12 13.664 12 13.25V2.75C12 2.336 11.664 2 11.25 2Z"/></svg>',
    step: '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M9.99993 13C9.99993 14.103 9.10293 15 7.99993 15C6.89693 15 5.99993 14.103 5.99993 13C5.99993 11.897 6.89693 11 7.99993 11C9.10293 11 9.99993 11.897 9.99993 13ZM13.2499 2C12.8359 2 12.4999 2.336 12.4999 2.75V4.027C11.3829 2.759 9.75993 2 7.99993 2C5.03293 2 2.47993 4.211 2.06093 7.144C2.00193 7.554 2.28793 7.934 2.69793 7.993C2.73393 7.999 2.76993 8.001 2.80493 8.001C3.17193 8.001 3.49293 7.731 3.54693 7.357C3.86093 5.159 5.77593 3.501 8.00093 3.501C9.52993 3.501 10.9199 4.264 11.7439 5.501H9.75093C9.33693 5.501 9.00093 5.837 9.00093 6.251C9.00093 6.665 9.33693 7.001 9.75093 7.001H13.2509C13.6649 7.001 14.0009 6.665 14.0009 6.251V2.751C14.0009 2.337 13.6649 2.001 13.2509 2.001L13.2499 2Z"/></svg>',
    back: '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M13.5 8.00023H3.70701L7.85301 3.85423C8.04801 3.65923 8.04801 3.34223 7.85301 3.14723C7.65801 2.95223 7.34101 2.95223 7.14601 3.14723L2.14601 8.14723C1.95101 8.34223 1.95101 8.65923 2.14601 8.85423L7.14601 13.8542C7.24401 13.9522 7.37201 14.0002 7.50001 14.0002C7.62801 14.0002 7.75601 13.9512 7.85401 13.8542C8.04901 13.6592 8.04901 13.3422 7.85401 13.1472L3.70801 9.00123H13.501C13.777 9.00123 14.001 8.77723 14.001 8.50123C14.001 8.22523 13.777 8.00123 13.501 8.00123L13.5 8.00023Z"/></svg>',
    // Engrenage : 8 dents autour d'un anneau avec trou central (construction
    // geometrique, le chemin codicon recopie etait deform).
    settings: '<svg width="16" height="16" viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg"><g fill="currentColor">'
      + '<rect x="6.9" y="0.8" width="2.2" height="3.6" rx="0.5"/>'
      + '<rect x="6.9" y="0.8" width="2.2" height="3.6" rx="0.5" transform="rotate(45 8 8)"/>'
      + '<rect x="6.9" y="0.8" width="2.2" height="3.6" rx="0.5" transform="rotate(90 8 8)"/>'
      + '<rect x="6.9" y="0.8" width="2.2" height="3.6" rx="0.5" transform="rotate(135 8 8)"/>'
      + '<rect x="6.9" y="0.8" width="2.2" height="3.6" rx="0.5" transform="rotate(180 8 8)"/>'
      + '<rect x="6.9" y="0.8" width="2.2" height="3.6" rx="0.5" transform="rotate(225 8 8)"/>'
      + '<rect x="6.9" y="0.8" width="2.2" height="3.6" rx="0.5" transform="rotate(270 8 8)"/>'
      + '<rect x="6.9" y="0.8" width="2.2" height="3.6" rx="0.5" transform="rotate(315 8 8)"/>'
      + '<path fill-rule="evenodd" d="M8 3.4a4.6 4.6 0 1 1 0 9.2 4.6 4.6 0 1 1 0-9.2zM8 6.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 1 0 0-3.2z"/>'
      + '</g></svg>'
  };
  let DISPLAY = ${displayJson};
  function setIcon(id, svg, title) {
    const button = document.getElementById(id);
    button.innerHTML = svg;
    button.title = title;
  }
  setIcon("btn-launch", ICONS.play, "Lancer depuis le debut");
  setIcon("btn-step", ICONS.step, "Pas a pas (instruction suivante)");
  setIcon("btn-cont", ICONS.cont, "Continuer l'execution");
  setIcon("btn-back", ICONS.back, "Pas a pas arriere");
  setIcon("btn-pause", ICONS.pause, "Pause");
  setIcon("btn-stop", ICONS.stop, "Arreter la session de debogage");
  setIcon("btn-settings", ICONS.settings, "Parametres d'affichage");
  let waitingInput = false;
  document.getElementById("btn-launch").onclick = () => vs.postMessage({ command: "launch" });
  document.getElementById("btn-step").onclick = () => vs.postMessage({ command: "step" });
  document.getElementById("btn-cont").onclick = () => vs.postMessage({ command: "continue" });
  document.getElementById("btn-back").onclick = () => vs.postMessage({ command: "back" });
  document.getElementById("btn-pause").onclick = () => vs.postMessage({ command: "pause" });
  document.getElementById("btn-stop").onclick = () => vs.postMessage({ command: "stop" });
  document.getElementById("btn-settings").onclick = () => vs.postMessage({ command: "settings" });
  // Curseur de vitesse d'execution : indices de la table native RARS
  // (0 = 0.05 inst/sec le plus lent, dernier indice = vitesse maximale).
  let speedTable = [];
  let speedIndex = 40;
  const speedSlider = document.getElementById("speed-slider");
  const speedLabel = document.getElementById("speed-label");
  function updateSpeedLabel() {
    const speed = speedTable[speedIndex];
    if (speed === undefined) {
      return;
    }
    speedLabel.textContent = speed >= 40
      ? "Vitesse maximale (sans interaction)"
      : "Vitesse d'execution : " + speed + " inst/sec";
  }
  speedSlider.addEventListener("input", () => {
    const index = parseInt(speedSlider.value, 10);
    if (Number.isNaN(index) || index === speedIndex) {
      return;
    }
    speedIndex = index;
    updateSpeedLabel();
    vs.postMessage({ command: "speed", index });
  });

  // ---- Memoire ----
  // Section repliable imitant la fenetre « Data Segment » de RARS : table
  // Adresse + 4 mots de 32 bits par ligne (little-endian), categorie affichee
  // (.data, .extern, heap, gp, sp, .text, MMIO) et options d'affichage
  // (adresses/valeurs hexadecimales, ASCII). La barre de defilement verticale
  // se deplace a l'interieur de la plage lue (4 Ko par demande).
  const MEM_WINDOW = 4096; // octets lus par demande : 256 lignes de 4 mots
  const MEM_ROW_WORDS = 4; // mots de 32 bits par ligne, comme RARS
  let running = false;
  // Section memoire ouverte par defaut.
  let memOpen = true;
  let memCategory = "10010000";
  // Derniere reponse du pont : re-rendue telle quelle quand une option change.
  let lastMem = null;
  const memHeader = document.getElementById("mem-header");
  const memBody = document.getElementById("mem-body");
  const memArrow = document.getElementById("mem-arrow");
  const memSegment = document.getElementById("mem-segment");
  const memHexAddr = document.getElementById("mem-hexaddr");
  const memHexVal = document.getElementById("mem-hexval");
  const memAscii = document.getElementById("mem-ascii");
  const memScroll = document.getElementById("mem-scroll");
  const memEl = document.getElementById("mem");
  function updateMemArrow() {
    memArrow.textContent = memOpen ? "\u25BE" : "\u25B8";
  }
  updateMemArrow();
  // Adresse de base de la categorie. Pour gp et sp, la fenetre est ancree sur
  // la valeur courante du registre (comme la fenetre Data Segment de RARS) :
  // elle demarre a sp, si bien que la valeur la plus recemment empilee
  // apparait en premiere ligne de la table (la pile grandit vers le bas, les
  // pousses successives descendent dans la table).
  function memBaseAddress() {
    if (memCategory === "gp" || memCategory === "sp") {
      const reg = lastRegs[memCategory];
      if (typeof reg !== "number") {
        return null;
      }
      const value = reg < 0 ? reg + 4294967296 : reg;
      return value & ~3;
    }
    return parseInt(memCategory, 16);
  }
  function requestMemory() {
    // La lecture marche aussi pendant l'execution : le pont lit alors la
    // memoire globale, deja celle de la simulation.
    if (!memOpen || !DISPLAY.showMemory) {
      return;
    }
    const base = memBaseAddress();
    if (base === null || Number.isNaN(base)) {
      return;
    }
    vs.postMessage({ command: "mem", address: base, length: MEM_WINDOW });
  }
  memHeader.addEventListener("click", () => {
    memOpen = !memOpen;
    memBody.hidden = !memOpen;
    updateMemArrow();
    if (memOpen) {
      requestMemory();
    }
  });
  memSegment.addEventListener("change", () => {
    memCategory = memSegment.value;
    requestMemory();
  });
  // Changement d'option d'affichage : re-rendu immediat de la derniere plage.
  for (const box of [memHexAddr, memHexVal, memAscii]) {
    box.addEventListener("change", () => {
      if (lastMem) {
        renderMemory(lastMem);
      }
    });
  }
  // Filet de securite : demande periodique tant que la section est ouverte,
  // independante des evenements regs du pont (le dedoublonnage des reponses
  // identiques rend ce sondage sans cout visible quand rien ne change).
  setInterval(() => {
    if (memOpen) {
      requestMemory();
    }
  }, 300);
  // Mot de 32 bits little-endian a l'octet index, ou null si incomplet.
  function memWord(bytes, read, index) {
    if (index + 4 > read) {
      return null;
    }
    return (bytes[index] | (bytes[index + 1] << 8) |
        (bytes[index + 2] << 16) | (bytes[index + 3] << 24)) | 0;
  }
  function fmtAscii(bytes, read, index) {
    let text = "";
    for (let i = 0; i < 4; i++) {
      const b = index + i < read ? bytes[index + i] : 0;
      text += b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : (b === 0 ? "\\\\0" : ".");
    }
    return text;
  }
  function renderMemory(m) {
    lastMem = m;
    // Conserve la position de defilement : un rafraichissement ne doit pas
    // ramener l'utilisateur en haut de la table.
    const scrollTop = memScroll.scrollTop;
    memEl.innerHTML = "";
    const bytes = (m.data.match(/../g) || []).map((h) => parseInt(h, 16));
    const read = Math.min(m.read, bytes.length);
    const head = document.createElement("tr");
    const thAddr = document.createElement("th");
    thAddr.textContent = "Adresse";
    head.appendChild(thAddr);
    for (let c = 0; c < MEM_ROW_WORDS; c++) {
      const th = document.createElement("th");
      th.textContent = "Valeur (+" + c * 4 + ")";
      head.appendChild(th);
    }
    memEl.appendChild(head);
    for (let r = 0; r * MEM_ROW_WORDS * 4 < read; r++) {
      const tr = document.createElement("tr");
      const addrTd = document.createElement("td");
      addrTd.className = "addr";
      const addr = m.base + r * MEM_ROW_WORDS * 4;
      addrTd.textContent = memHexAddr.checked
        ? "0x" + addr.toString(16).toUpperCase().padStart(8, "0")
        : String(addr);
      tr.appendChild(addrTd);
      for (let c = 0; c < MEM_ROW_WORDS; c++) {
        const td = document.createElement("td");
        const index = r * MEM_ROW_WORDS * 4 + c * 4;
        const word = memWord(bytes, read, index);
        if (word === null) {
          td.className = "empty";
        } else if (memAscii.checked) {
          td.textContent = fmtAscii(bytes, read, index);
        } else {
          td.textContent = memHexVal.checked
            ? "0x" + (word >>> 0).toString(16).toUpperCase().padStart(8, "0")
            : String(word);
        }
        tr.appendChild(td);
      }
      memEl.appendChild(tr);
    }
    if (read === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = MEM_ROW_WORDS + 1;
      td.textContent = "Adresse non lisible (segment non mappe).";
      tr.appendChild(td);
      memEl.appendChild(tr);
    }
    memScroll.scrollTop = scrollTop;
  }

  // Noms ABI -> numero de registre xN (ordre RARS : zero ra sp gp tp t0 t1 t2 s0 s1 a0..a7 s2..s11 t3..t6)
  const INT_ORDER = ["zero","ra","sp","gp","tp","t0","t1","t2","s0","s1","a0","a1","a2","a3","a4","a5","a6","a7",
    "s2","s3","s4","s5","s6","s7","s8","s9","s10","s11","t3","t4","t5","t6"];
  const XNAMES = {};
  INT_ORDER.forEach((n, i) => { XNAMES[n] = "x" + i; });

  // Etiquettes attachees aux registres par les commentaires du programme
  // (« li t0,0 # t0="compteur" ») : affichees en survol de chaque registre.
  let registerLabels = {};
  // Dernier etat connu des registres : pour re-rendre la grille quand des
  // etiquettes arrivent pendant l'execution (affichage dynamique).
  let lastRegs = {};
  let lastFp = {};

  function fmtHex(v) {
    return (v < 0 ? v + 4294967296 : v).toString(16).padStart(8, "0").toUpperCase();
  }
  function fmtDec(v) {
    return String(v);
  }
  // Registre flottant : le pont envoie {bits, value} (bits bruts en hexa,
  // valeur deja interpretee en float ou double cote Java — une valeur 64 bits
  // depasserait la precision des nombres JSON si on la decodait ici).
  function fpHex(v) {
    return v.bits;
  }
  function sameValue(a, b) {
    if (b && typeof b === "object") {
      return a !== undefined && typeof a === "object" && a.bits === b.bits;
    }
    return a === b;
  }
  // Ordre alternatif par usage (parametre registerOrder = abiGroups) : les
  // registres reserves, puis les temporaires t, puis les arguments a, puis
  // les sauvegardes s.
  const ABI_GROUP_ORDER = ["zero","ra","sp","gp","tp","t0","t1","t2","t3","t4","t5","t6",
    "a0","a1","a2","a3","a4","a5","a6","a7",
    "s0","s1","s2","s3","s4","s5","s6","s7","s8","s9","s10","s11"];
  function fpIndex(name) {
    const n = parseInt(name.replace(/[^0-9]/g, ""), 10);
    return Number.isNaN(n) ? 0 : n;
  }
  // Trie les registres selon le parametre registerOrder (les flottants sont
  // toujours dans l'ordre de leurs numeros fN).
  function orderedRegs(regs) {
    const entries = Object.entries(regs).filter(([name]) => name !== "pc");
    const isFp = entries.length > 0 && entries[0][1] && typeof entries[0][1] === "object";
    if (isFp) {
      entries.sort((a, b) => fpIndex(a[0]) - fpIndex(b[0]));
      return entries;
    }
    const names = DISPLAY.registerOrder === "abiGroups" ? ABI_GROUP_ORDER : INT_ORDER;
    const rank = {};
    names.forEach((n, i) => { rank[n] = i; });
    entries.sort((a, b) => (rank[a[0]] !== undefined ? rank[a[0]] : 99)
      - (rank[b[0]] !== undefined ? rank[b[0]] : 99));
    return entries;
  }

  function renderGrid(el, regs, changed) {
    el.innerHTML = "";
    const changes = DISPLAY.highlightChanged ? changed : {};
    for (const [name, value] of orderedRegs(regs)) {
      const isFp = value && typeof value === "object";
      const cell = document.createElement("div");
      cell.className = "cell" + (changes[name] !== undefined && !sameValue(changes[name], value) ? " changed" : "");
      const label = document.createElement("span");
      label.className = "name";
      // Nom affiche selon le parametre registerNumbering : « t0 (x5) »,
      // « t0 » ou « x5 » (les flottants gardent leur nom fN).
      label.textContent = !isFp && XNAMES[name]
        ? (DISPLAY.registerNumbering === "x" ? XNAMES[name]
          : DISPLAY.registerNumbering === "abi" ? name
          : name + " (" + XNAMES[name] + ")")
        : name;
      const userLabel = DISPLAY.showRegisterLabels
        ? (registerLabels[name] !== undefined ? registerLabels[name]
          : (XNAMES[name] !== undefined ? registerLabels[XNAMES[name]] : undefined))
        : undefined;
      if (userLabel) {
        // Etiquette uniquement en survol : ecrire le texte dans la cellule
        // rendait les valeurs illisibles (« t0 (x5) : compteur 075BCD15… »).
        cell.title = name + " = « " + userLabel + " »";
      }
      cell.appendChild(label);
      // Groupe de valeurs (hexa et/ou decimal), colle au bord droit de la
      // cellule par la classe « vals ».
      const vals = document.createElement("span");
      vals.className = "vals";
      // Formats selon les parametres registerValueFormat (entiers) et
      // fpValueFormat (flottants) : les deux, ou un seul des deux.
      const showHex = isFp ? DISPLAY.fpValueFormat !== "value" : DISPLAY.registerValueFormat !== "decimal";
      const showDec = isFp ? DISPLAY.fpValueFormat !== "bits" : DISPLAY.registerValueFormat !== "hex";
      if (showHex) {
        const hex = document.createElement("span");
        hex.className = "val";
        hex.textContent = isFp ? fpHex(value) : fmtHex(value);
        vals.appendChild(hex);
      }
      if (showDec) {
        const dec = document.createElement("span");
        // En mode mixte la valeur decimale est secondaire (classe « dec »,
        // attenuee) ; en mode decimal seul c'est la valeur principale, elle
        // porte la largeur « val ».
        dec.className = showHex ? "dec" : "val";
        dec.textContent = isFp ? value.value : fmtDec(value);
        vals.appendChild(dec);
      }
      cell.appendChild(vals);
      el.appendChild(cell);
    }
  }
  const currentEl = document.getElementById("current");
  const statusEl = document.getElementById("status");
  // Correspondance parametre memoryDefaultSegment -> valeur du select du panneau.
  const SEGMENT_VALUES = {
    data: "10010000", extern: "10000000", heap: "10040000",
    gp: "gp", sp: "sp", text: "00400000", mmio: "ffff0000"
  };
  // Derniere position affichee (PC + instruction) : conservee pour re-rendre
  // la zone « instruction courante » quand l'option showCurrentInstruction
  // change pendant une session.
  let lastPos = null;
  function renderCurrent(pos) {
    lastPos = pos;
    if (!pos || !pos.instruction || !DISPLAY.showCurrentInstruction) {
      currentEl.style.visibility = "hidden";
      return;
    }
    currentEl.style.visibility = "visible";
    currentEl.textContent = "PC " + fmtHex(pos.pc) + "\\n" + pos.instruction +
      (pos.expanded && pos.expanded !== pos.instruction ? "  =>  " + pos.expanded : "");
  }
  // Largeurs minimales des colonnes de registres, adaptees a ce qui est
  // affiche, en fonction du nom le plus long du mode choisi (« s10 (x18) »
  // = 9ch, « zero » = 4ch, « x31 » = 3ch) et du format de valeur
  // (hexadecimal 8ch, decimal jusqu'a 11ch avec le signe).
  function updateRegisterWidths() {
    const style = document.body.style;
    style.setProperty("--name-w",
      DISPLAY.registerNumbering === "both" ? "9ch"
      : DISPLAY.registerNumbering === "abi" ? "4ch" : "3ch");
    style.setProperty("--val-w",
      DISPLAY.registerValueFormat === "decimal" ? "11ch"
      : DISPLAY.registerValueFormat === "hex" ? "8ch" : "9ch");
  }
  // Applique les options d'affichage : visibilite des sections, options de la
  // memoire, puis re-rendu des registres et de la table memoire.
  function applyDisplay() {
    updateRegisterWidths();
    document.getElementById("fp-section").hidden = !DISPLAY.showFloatingPoint;
    document.getElementById("mem-section").hidden = !DISPLAY.showMemory;
    renderCurrent(lastPos);
    memHexAddr.checked = DISPLAY.memoryHexAddresses;
    memHexVal.checked = DISPLAY.memoryHexValues;
    memAscii.checked = DISPLAY.memoryShowAscii;
    const seg = SEGMENT_VALUES[DISPLAY.memoryDefaultSegment];
    if (seg !== undefined && memSegment.value !== seg) {
      memSegment.value = seg;
      memCategory = seg;
    }
    renderGrid(document.getElementById("regs"), lastRegs, {});
    renderGrid(document.getElementById("fp"), lastFp, {});
    if (lastMem) {
      renderMemory(lastMem);
    }
    if (DISPLAY.showMemory && memOpen) {
      requestMemory();
    }
  }
  applyDisplay();
  window.addEventListener("message", (event) => {
    const m = event.data;
    if (m.type === "display") {
      DISPLAY = m.settings || DISPLAY;
      applyDisplay();
      return;
    }
    if (m.type === "labels") {
      registerLabels = m.labels || {};
      // Re-rend immediatement les registres avec les nouvelles etiquettes.
      renderGrid(document.getElementById("regs"), lastRegs, {});
      renderGrid(document.getElementById("fp"), lastFp, {});
      return;
    }
    if (m.type === "speed") {
      speedTable = m.table || [];
      speedIndex = Math.max(0, Math.min(m.index ?? speedIndex, speedTable.length - 1));
      speedSlider.min = 0;
      speedSlider.max = speedTable.length - 1;
      // Affectation programmatique : declenche pas d'evenement input.
      speedSlider.value = speedIndex;
      updateSpeedLabel();
      return;
    }
    if (m.type === "state") {
      running = m.running === true;
      statusEl.textContent = m.status;
      if (!running) {
        requestMemory();
      }
      return;
    }
    if (m.type === "update") {
      running = false;
      waitingInput = false;
      lastRegs = m.registers || {};
      lastFp = m.fp || {};
      renderGrid(document.getElementById("regs"), m.registers, m.changed || {});
      renderGrid(document.getElementById("fp"), m.fp, m.changed || {});
      renderCurrent({ pc: m.pc, instruction: m.instruction, expanded: m.expanded });
      const reasons = {
        BREAKPOINT: "point d'arret",
        PAUSE_TAG: "pause (balise @pause)",
        MAX_STEPS: "pas-a-pas",
        PAUSE: "en pause",
        STOP: "arrete",
        BACKSTEP: "precedent",
        NORMAL_TERMINATION: "termine",
        CLIFF_TERMINATION: "sortie de la zone de code",
        EXCEPTION: "exception"
      };
      const base = reasons[m.reason] || m.reason;
      statusEl.textContent = m.terminated
        ? base + (m.exitCode !== undefined ? " (code de sortie " + m.exitCode + ")" : "")
        : base + (m.line !== undefined ? " — ligne " + m.line : "");
      requestMemory();
      return;
    }
    if (m.type === "mem") {
      // Reponse identique a la precedente : rien a re-rendre (evite de
      // reconstruire la table a chaque battement du ticker sans changement).
      if (!(lastMem && lastMem.base === m.base && lastMem.read === m.read
          && lastMem.data === m.data)) {
        renderMemory(m);
      }
      return;
    }
    if (m.type === "regs") {
      // Rafraichissement periodique en execution continue : registres + ligne
      // courante (afin de suivre l'execution comme en pas-a-pas).
      lastRegs = m.registers || {};
      lastFp = m.fp || {};
      renderGrid(document.getElementById("regs"), m.registers, m.changed || {});
      renderGrid(document.getElementById("fp"), m.fp, m.changed || {});
      if (m.pc !== undefined) {
        renderCurrent({ pc: m.pc, instruction: m.instruction, expanded: m.expanded });
      }
      if (m.waitingInput === true) {
        waitingInput = true;
        statusEl.textContent = "en attente d'une entree : repondez dans le terminal « RARS (console) »";
      } else if (waitingInput) {
        waitingInput = false;
        statusEl.textContent = "en execution…";
      }
      // Rafraichit la memoire affichee a chaque position periodique, y
      // compris pendant l'execution (suivi « au fur et a mesure »).
      requestMemory();
      return;
    }
  });
  `;
}
