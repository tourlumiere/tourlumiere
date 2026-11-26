#!/usr/bin/env python3
"""La machine de Moles — a small window for running mechanical_critic.py
without the terminal. Opened by double-clicking "Machine de Moles.command"."""
import os
import subprocess
import sys
import threading
import time
import tkinter as tk
import webbrowser
from pathlib import Path
from tkinter import filedialog, messagebox, ttk

HERE = Path(__file__).resolve().parent
SCRIPT = HERE / "mechanical_critic.py"


class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("La machine de Moles")
        self.geometry("780x760")
        self.minsize(640, 520)
        self.proc = None
        self.last_report = None

        self.images = tk.StringVar()
        self.repertoire = tk.StringVar()
        self.out = tk.StringVar()
        self.semantic = tk.BooleanVar(value=True)
        self.permute = tk.IntVar(value=0)
        self.capacity = tk.StringVar(value="100 bits (Moles: 80–100 bits in 8–10 s)")
        self.threshold = tk.StringVar(value="top quarter")
        self.w = {k: tk.DoubleVar(value=1.0) for k in ("red", "rep", "sym", "opt")}

        pad = {"padx": 10, "pady": 4}
        f = ttk.Frame(self)
        f.pack(fill="both", expand=True, padx=12, pady=10)
        f.columnconfigure(1, weight=1)

        ttk.Label(f, text="La machine de Moles", font=("Georgia", 20)).grid(row=0, column=0, columnspan=3, sticky="w", pady=(0, 8))

        def folder_row(r, label, var, hint):
            ttk.Label(f, text=label).grid(row=r, column=0, sticky="w", **pad)
            ttk.Entry(f, textvariable=var).grid(row=r, column=1, sticky="ew", **pad)
            ttk.Button(f, text="Choose…", command=lambda: self.pick(var)).grid(row=r, column=2, **pad)
            ttk.Label(f, text=hint, foreground="#777").grid(row=r + 1, column=1, sticky="w", padx=10)

        folder_row(1, "Images", self.images, "the folder of images to analyse, or leave empty and use web addresses below")
        folder_row(3, "Repertoire (optional)", self.repertoire, "corpus that sets the receptor's norm; empty = the images themselves")
        folder_row(5, "Save results in", self.out, "empty = a 'moles_runs' folder next to the images")

        web = ttk.LabelFrame(f, text="Or images from the web: one address per line (a page, or direct image links)")
        web.grid(row=7, column=0, columnspan=3, sticky="ew", pady=(8, 0))
        web.columnconfigure(0, weight=1)
        self.web = tk.Text(web, height=3, font=("Menlo", 11))
        self.web.grid(row=0, column=0, sticky="ew", padx=10, pady=6)
        mx = ttk.Frame(web)
        mx.grid(row=0, column=1, sticky="n", padx=6, pady=6)
        ttk.Label(mx, text="max images").pack()
        self.max_web = tk.IntVar(value=60)
        ttk.Spinbox(mx, from_=5, to=500, increment=5, textvariable=self.max_web, width=5).pack()

        opts = ttk.LabelFrame(f, text="Settings")
        opts.grid(row=8, column=0, columnspan=3, sticky="ew", pady=8)
        opts.columnconfigure(1, weight=1)
        ttk.Checkbutton(opts, text="Semantic channel (CLIP): meaning vs form, iconicity", variable=self.semantic)\
            .grid(row=0, column=0, columnspan=4, sticky="w", **pad)
        ttk.Label(opts, text="Apperception window").grid(row=1, column=0, sticky="w", **pad)
        ttk.Combobox(opts, textvariable=self.capacity, state="readonly", width=32,
                     values=["100 bits (Moles: 80–100 bits in 8–10 s)", "80 bits (Moles, lower bound)", "160 bits (Frank: 16 bits/s × 10 s)"])\
            .grid(row=1, column=1, sticky="w", **pad)
        ttk.Label(opts, text="Works retained").grid(row=2, column=0, sticky="w", **pad)
        ttk.Combobox(opts, textvariable=self.threshold, state="readonly", width=32,
                     values=["top quarter", "top half", "top tenth"]).grid(row=2, column=1, sticky="w", **pad)
        ttk.Label(opts, text="Permutations per work").grid(row=3, column=0, sticky="w", **pad)
        ttk.Spinbox(opts, from_=0, to=10, textvariable=self.permute, width=5).grid(row=3, column=1, sticky="w", **pad)

        wt = ttk.LabelFrame(f, text="Table de valeurs: the aesthetician's weights")
        wt.grid(row=9, column=0, columnspan=3, sticky="ew")
        names = {"red": "redundancy", "rep": "repetitions", "sym": "symmetry", "opt": "un peu trop"}
        for i, (k, v) in enumerate(self.w.items()):
            ttk.Label(wt, text=names[k]).grid(row=0, column=i * 2, sticky="e", padx=(10, 2), pady=6)
            ttk.Spinbox(wt, from_=0, to=5, increment=0.5, textvariable=v, width=4).grid(row=0, column=i * 2 + 1, sticky="w")

        bar = ttk.Frame(f)
        bar.grid(row=10, column=0, columnspan=3, sticky="ew", pady=8)
        self.run_btn = ttk.Button(bar, text="Run the machine", command=self.run)
        self.run_btn.pack(side="left")
        self.open_btn = ttk.Button(bar, text="Open last report", command=self.open_report, state="disabled")
        self.open_btn.pack(side="left", padx=8)
        ttk.Button(bar, text="Equations & sources", command=self.open_methode).pack(side="left")
        self.status = ttk.Label(bar, text="")
        self.status.pack(side="left", padx=8)

        self.log = tk.Text(f, height=12, font=("Menlo", 11), bg="#f4f1ea", relief="flat")
        self.log.grid(row=11, column=0, columnspan=3, sticky="nsew")
        f.rowconfigure(11, weight=1)

    def pick(self, var):
        d = filedialog.askdirectory()
        if d:
            var.set(d)

    def write(self, s):
        self.log.insert("end", s)
        self.log.see("end")

    def run(self):
        imgs = self.images.get().strip()
        web = [l.strip() for l in self.web.get("1.0", "end").splitlines() if l.strip()]
        if not web and (not imgs or not Path(imgs).is_dir()):
            messagebox.showwarning("La machine de Moles", "Choose a folder of images, or paste one or more web addresses.")
            return
        stamp = time.strftime('%Y-%m-%d_%H%M')
        if web:
            from urllib.parse import urlparse
            name = urlparse(web[0] if "://" in web[0] else "https://" + web[0]).netloc.replace("www.", "") or "web"
            default_out = Path.home() / "Documents" / "moles_runs" / f"{name}_{stamp}"
        else:
            default_out = Path(imgs).parent / "moles_runs" / f"{Path(imgs).name}_{stamp}"
        out = self.out.get().strip() or str(default_out)
        src = ["--web", *web, "--max-web", str(int(self.max_web.get()))] if web else [imgs]
        cmd = [sys.executable, str(SCRIPT), *src, "--out", out,
               "--capacity-bits", self.capacity.get().split()[0],
               "--threshold", {"top quarter": "q0.75", "top half": "q0.5", "top tenth": "q0.9"}[self.threshold.get()],
               "--weights", ",".join(f"{k}={v.get()}" for k, v in self.w.items()),
               "--permute", str(int(self.permute.get()))]
        if self.repertoire.get().strip():
            cmd += ["--repertoire-from", self.repertoire.get().strip()]
        if not self.semantic.get():
            cmd += ["--no-semantic"]
        self.log.delete("1.0", "end")
        self.run_btn.config(state="disabled")
        self.status.config(text="running…")
        self.last_report = Path(out) / "report.html"
        threading.Thread(target=self._worker, args=(cmd,), daemon=True).start()

    def _worker(self, cmd):
        env = dict(os.environ, HF_HUB_DISABLE_TELEMETRY="1", PYTHONUNBUFFERED="1")
        try:
            self.proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env)
            for line in self.proc.stdout:
                if "Warning" in line or "warnings.warn" in line:
                    continue
                self.after(0, self.write, line)
            code = self.proc.wait()
        except Exception as e:  # noqa
            self.after(0, self.write, f"\n{e}\n")
            code = 1
        self.after(0, self._done, code)

    def _done(self, code):
        self.run_btn.config(state="normal")
        if code == 0 and self.last_report and self.last_report.exists():
            self.status.config(text="done")
            self.open_btn.config(state="normal")
            self.open_report()
        else:
            self.status.config(text="stopped with an error: see the log")

    def open_methode(self):
        try:
            sys.path.insert(0, str(HERE))
            import importlib, methode
            importlib.reload(methode)
            p = HERE / "methode.html"
            p.write_text(methode.standalone_html(), encoding="utf-8")
            webbrowser.open(p.as_uri())
        except Exception as e:  # noqa
            messagebox.showerror("La machine de Moles", f"Could not build the equations page: {e}")

    def open_report(self):
        if self.last_report and self.last_report.exists():
            webbrowser.open(self.last_report.as_uri())


if __name__ == "__main__":
    App().mainloop()
