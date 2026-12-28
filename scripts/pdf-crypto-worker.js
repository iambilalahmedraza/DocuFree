/* The QPDF CLI runs in a dedicated worker with an in-memory filesystem. */
self.onmessage = async ({ data }) => {
  try {
    importScripts("/pdf-engine/qpdf.js");
    const engine = await self.Module({
      locateFile: (file) => "/pdf-engine/" + file,
      print: () => {},
      printErr: () => {},
    });
    engine.FS.writeFile("/input.pdf", new Uint8Array(data.bytes));
    const args =
      data.mode === "protect"
        ? [
            "--encrypt",
            data.password,
            data.owner,
            "256",
            "--",
            "/input.pdf",
            "/output.pdf",
          ]
        : [
            "--password=" + data.password,
            "--decrypt",
            "/input.pdf",
            "/output.pdf",
          ];
    const status = engine.callMain(args);
    if (typeof status === "number" && status !== 0 && status !== 3)
      throw Error("Failed");
    const result = engine.FS.readFile("/output.pdf").slice();
    self.postMessage({ bytes: result.buffer }, [result.buffer]);
  } catch {
    self.postMessage({
      error:
        "PDF password operation failed. Check the password and that the PDF is valid.",
    });
  }
};
