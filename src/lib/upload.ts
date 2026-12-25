import { toast } from "sonner";

/**
 * Sends a file to a device and resolves with where it landed there. XHR
 * rather than fetch, for upload progress (0–1).
 */
export function uploadFile(
  device: string,
  file: File,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/uploads?device=${encodeURIComponent(device)}`);
    xhr.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      let json: { path?: string; error?: string } = {};
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        // Not ours; fall through to the status.
      }
      if (xhr.status === 200 && json.path) resolve(json.path);
      else reject(new Error(json.error ?? `Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Upload failed: connection lost"));
    xhr.onabort = () => reject(new DOMException("Cancelled", "AbortError"));
    signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(file);
  });
}

/** A path as typed into a shell or a prompt: quoted only if it needs it. */
export function shellPath(p: string) {
  return /^[\w./~+-]+$/.test(p) ? p : `'${p.replace(/'/g, `'\\''`)}'`;
}

/**
 * Uploads files to a device, showing progress, and types their paths, as
 * dragging a file into a local terminal would. Claude Code attaches an image
 * when it sees its path. True once typed.
 */
export async function attachFiles(
  device: string,
  files: File[],
  type: (text: string) => boolean,
) {
  const abort = new AbortController();
  const total = files.reduce((n, f) => n + f.size, 0) || 1;
  const sent = files.map(() => 0);
  const what = files.length === 1 ? files[0].name : `${files.length} files`;
  const id = toast.loading(`Uploading ${what}`);
  const show = () => {
    const done = sent.reduce((a, b) => a + b, 0) / total;
    toast.loading(`Uploading ${what} ${Math.round(done * 100)}%`, {
      id,
      action: { label: "Cancel", onClick: () => abort.abort() },
    });
  };
  show();
  try {
    const paths = await Promise.all(
      files.map((f, i) =>
        uploadFile(
          device,
          f,
          (fraction) => {
            sent[i] = fraction * f.size;
            show();
          },
          abort.signal,
        ),
      ),
    );
    toast.dismiss(id);
    if (!type(`${paths.map(shellPath).join(" ")} `)) {
      throw new Error(
        "Uploaded, but the terminal isn't connected, so its path wasn't typed. Try again.",
      );
    }
    return true;
  } catch (err) {
    abort.abort();
    if (err instanceof DOMException && err.name === "AbortError") {
      toast.dismiss(id);
    } else {
      toast.error(err instanceof Error ? err.message : "Upload failed", { id });
    }
    return false;
  }
}
