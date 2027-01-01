const $ = (id) => document.getElementById(id);
const KEY = "minicode-files";
const starter = {
  "index.html": "<h1>Helo dunia</h1>\n<p>Tekan Jalankan untuk pratonton.</p>",
  "main.js": "console.log('Helo dari Mini Code');",
  "main.cpp": '#include <iostream>\n\nint main() {\n    std::cout << "Berjaya jalankan C++!\\n";\n}\n',
};
let files = { ...starter };
try { files = JSON.parse(localStorage.getItem(KEY)) || files; } catch {}
// Bawa masuk fail yang disimpan oleh versi lain (miniCodeFail), sekali sahaja
try {
  const other = JSON.parse(localStorage.getItem("miniCodeFail"));
  if (other && !localStorage.getItem("minicode-imported")) {
    for (const [name, code] of Object.entries(other)) if (!Object.hasOwn(files, name)) files[name] = code;
    localStorage.setItem(KEY, JSON.stringify(files));
    localStorage.setItem("minicode-imported", "1");
  }
} catch {}
let current = Object.keys(files)[0];
let stdin = "";
let editor, worker, timer;

const has = (name) => Object.hasOwn(files, name);
const languages = { js: "javascript", ts: "typescript", html: "html", css: "css", cpp: "cpp", json: "json", md: "markdown", py: "python" };
const language = (name) => languages[name.split(".").pop()] || "plaintext";

function print(text, type = "") {
  const line = document.createElement("div");
  line.className = type;
  line.textContent = text;
  $("output").append(line);
  $("screen").scrollTop = $("screen").scrollHeight;
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(files)); }
  catch { print("Amaran: tidak dapat simpan dalam browser. Muat turun fail anda.", "error"); }
}

function show(name) {
  current = name;
  $("preview").hidden = true;
  $("files").replaceChildren(...Object.keys(files).sort().map((file) => {
    const button = document.createElement("button");
    button.textContent = file;
    button.className = file === current ? "active" : "";
    button.onclick = () => show(file);
    return button;
  }));
  if (!editor) return;
  editor.updateOptions({ readOnly: !has(name) });
  editor.setValue(has(name) ? files[name] : "");
  monaco.editor.setModelLanguage(editor.getModel(), language(name || ""));
}

function create(name) {
  name = name?.trim();
  if (!name || name === "__proto__") return print("Nama fail diperlukan.", "error");
  if (!has(name)) files[name] = "";
  save();
  show(name);
}

function run(name = current) {
  if (!has(name)) return print("Fail tidak dijumpai.", "error");
  if (name.endsWith(".html")) {
    $("preview").srcdoc = files[name];
    $("preview").hidden = false;
    return print(`Pratonton ${name}. Taip "close" untuk tutup.`);
  }
  if (name.endsWith(".cpp")) return runCpp(name);
  if (!name.endsWith(".js")) return print("Hanya fail .js, .html dan .cpp boleh dijalankan.", "error");
  worker?.terminate();
  clearTimeout(timer);
  const setup = "console.log = console.error = (...a) => postMessage(a.map(String).join(' '));\n";
  const url = URL.createObjectURL(new Blob([setup + files[name]], { type: "text/javascript" }));
  worker = new Worker(url);
  worker.onmessage = (e) => print(e.data);
  worker.onerror = (e) => print(e.message, "error");
  timer = setTimeout(() => worker.terminate(), 5000); // had masa untuk gelung tanpa henti
}

// C++ dikompil oleh perkhidmatan percuma wandbox.org (kod dihantar ke sana)
async function runCpp(name) {
  // Jika kod minta input, tanya terus dengan kotak pop-up
  if (/\b(cin|scanf|getline)\b/.test(files[name])) {
    const answer = prompt("Masukkan input (asingkan dengan ruang):", stdin.trim());
    if (answer === null) return;
    stdin = answer + "\n";
    $("input").value = "";
  }
  print(`Mengompil ${name}...`);
  try {
    const response = await fetch("https://wandbox.org/api/compile.json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ compiler: "gcc-head", code: files[name], stdin }),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const result = await response.json();
    const failed = result.status !== "0";
    if (result.compiler_error) print(result.compiler_error, failed ? "error" : "");
    if (result.program_output) print(result.program_output);
    if (result.program_error) print(result.program_error, "error");
    print(failed ? `Gagal (kod ${result.status || result.signal})` : "Selesai.", failed ? "error" : "cmd");
  } catch (error) {
    print(`Tidak dapat hubungi pengompil C++: ${error.message}`, "error");
  }
}

const commands = {
  help: () => print("help, ls, open <fail>, touch <fail>, rm <fail>, run [fail], close, clear, input <nilai untuk cin>"),
  ls: () => print(Object.keys(files).sort().join("\n")),
  open: (name) => has(name) ? show(name) : print("Fail tidak dijumpai.", "error"),
  touch: (name) => create(name),
  rm: (name) => {
    if (!has(name)) return print("Fail tidak dijumpai.", "error");
    delete files[name];
    save();
    show(name === current ? Object.keys(files)[0] : current);
  },
  run: (name) => run(name || current),
  input: (text) => { stdin = text + "\n"; print("Input untuk cin disimpan. Tekan Jalankan."); },
  close: () => { $("preview").hidden = true; $("preview").srcdoc = ""; },
  clear: () => $("output").replaceChildren(),
};

$("form").onsubmit = (e) => {
  e.preventDefault();
  const [name, ...args] = $("input").value.trim().split(/\s+/);
  print(`$ ${$("input").value}`, "cmd");
  $("input").value = "";
  if (!name) return;
  if (!Object.hasOwn(commands, name)) return print(`${name}: arahan tidak dijumpai`, "error");
  commands[name](args.join(" "));
};

$("new").onclick = () => { const name = prompt("Nama fail:"); if (name) create(name); };
$("run").onclick = () => run();
$("open").onclick = () => $("picker").click();
$("picker").onchange = async () => {
  for (const file of $("picker").files) {
    if (has(file.name) && !confirm(`Ganti ${file.name}?`)) continue;
    files[file.name] = await file.text();
    save();
    show(file.name);
  }
  $("picker").value = "";
};
$("download").onclick = () => {
  if (!has(current)) return;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([files[current]]));
  link.download = current;
  link.click();
};

show(current);
print('Taip "help" untuk senarai arahan.');

require.config({ paths: { vs: "https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs" } });
require(["vs/editor/editor.main"], () => {
  $("editor").textContent = "";
  editor = monaco.editor.create($("editor"), { theme: "vs-dark", automaticLayout: true, minimap: { enabled: false }, wordWrap: "on", padding: { top: 10 } });
  editor.onDidChangeModelContent(() => {
    if (has(current)) { files[current] = editor.getValue(); save(); }
  });
  show(current);
});

// Butang untuk kosongkan kod dalam editor
const wipe = document.createElement("button");
wipe.textContent = "Padam kod";
wipe.onclick = () => {
  if (editor && has(current) && confirm(`Padam semua kod dalam ${current}?`)) editor.setValue("");
};
$("run").before(wipe);
