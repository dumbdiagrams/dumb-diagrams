import { afterEach, describe, expect, it, vi } from "vitest";

import { createEmptyDocument, type LayoutResult } from "@dumb-diagrams/runtime/core";
import { resolveAnnotationBounds } from "@dumb-diagrams/runtime/render";
import type { PortableSvgError } from "@dumb-diagrams/runtime/render";
import { errAsync, okAsync } from "neverthrow";

import {
  collectSelectionEntities,
  downloadTextResult,
  encodeGif,
  exportDgmFileResult,
  exportDiagramFile,
  EXPORT_FORMAT_CAPABILITIES,
  filenameWithExtension,
  getExportBounds,
  isExportFormatSupported,
  lzwEncode,
  makeImagePdf,
  RASTER_EXPORT_LIMITS,
  toDiagramXml,
  toStandaloneHtml,
  validateRasterDimensions,
  sanitizeFilename,
  supportsExportSourceOption,
} from "./export-actions";

afterEach(() => {
  vi.unstubAllGlobals();
});

function exportArgs(format: "dgm" | "svg" | "png" = "dgm") {
  return {
    title: "diagram",
    source: "diagram demo {\n  grammar aws\n}\n",
    doc: createEmptyDocument("demo"),
    layout: {} as LayoutResult,
    selection: [],
    options: {
      format,
      scope: "all" as const,
      size: "diagram" as const,
      appearance: "light" as const,
      transparentBackground: false,
      includeSource: true,
      zoom: 100,
      width: 640,
      height: 480,
      dpi: 100,
      borderWidth: 0,
      grid: false,
    },
    getPortableSvg: vi.fn(() =>
      okAsync<string, PortableSvgError>('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'),
    ),
  };
}

function stubDownload({ click = vi.fn() }: { click?: ReturnType<typeof vi.fn> } = {}) {
  const createObjectURL = vi.fn(() => "blob:export");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
  vi.stubGlobal("document", { createElement: () => ({ click }) });
  vi.stubGlobal("window", {
    setTimeout: (callback: () => void) => {
      callback();
      return 0;
    },
  });
  return { click, createObjectURL, revokeObjectURL };
}

describe("export filenames", () => {
  it("advertises source embedding only for formats that preserve it", () => {
    expect(
      Object.entries(EXPORT_FORMAT_CAPABILITIES)
        .filter(([, capabilities]) => capabilities.sourceOption)
        .map(([format]) => format),
    ).toEqual(["svg", "html"]);
    expect(supportsExportSourceOption("png")).toBe(false);
    expect(supportsExportSourceOption("pdf")).toBe(false);
    expect(supportsExportSourceOption("gif")).toBe(false);
    expect(supportsExportSourceOption("svg")).toBe(true);
    expect(supportsExportSourceOption("html")).toBe(true);
  });

  it("does not advertise WebP when the browser silently encodes PNG", () => {
    const toDataURL = vi.fn(() => "data:image/png;base64,placeholder");
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, toDataURL }) });
    try {
      expect(isExportFormatSupported("webp")).toBe(false);
      expect(isExportFormatSupported("webp")).toBe(false);
      expect(isExportFormatSupported("png")).toBe(true);
      expect(toDataURL).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("removes path-like and unsupported filename characters", () => {
    expect(sanitizeFilename("../My Diagram: v2.dgm")).toBe("My-Diagram-v2.dgm");
    expect(sanitizeFilename("...")).toBe("diagram");
  });

  it("replaces an existing extension with the requested format", () => {
    expect(filenameWithExtension("My diagram.dgm", "svg")).toBe("My-diagram.svg");
    expect(filenameWithExtension("", ".dgm")).toBe("diagram.dgm");
  });

  it("auto-fills selection bounds around the selected live entities", () => {
    const doc = createEmptyDocument("selection-bounds");
    doc.resources.push(
      { id: "source", type: "s3", label: {}, role: "primary", props: {} },
      { id: "target", type: "lambda", label: {}, role: "primary", props: {} },
    );
    doc.edges.push({ id: "flow", source: "source", target: "target", style: "solid" });
    const layout = {
      nodes: [
        {
          id: "source",
          type: "resource" as const,
          icon: { x: 100, y: 120, w: 48, h: 48 },
          label: { x: 96, y: 172, w: 56, h: 32 },
          obstacle: { x: 96, y: 120, w: 56, h: 84 },
          role: "primary" as const,
          resourceType: "s3",
          serviceLabel: "S3",
        },
        {
          id: "target",
          type: "resource" as const,
          icon: { x: 520, y: 120, w: 48, h: 48 },
          label: { x: 516, y: 172, w: 56, h: 32 },
          obstacle: { x: 512, y: 120, w: 64, h: 84 },
          role: "primary" as const,
          resourceType: "lambda",
          serviceLabel: "Lambda",
        },
      ],
      groups: [],
      edges: [
        {
          id: "flow",
          source: "source",
          target: "target",
          points: [
            { x: 152, y: 162 },
            { x: 512, y: 162 },
          ],
          style: "solid" as const,
        },
      ],
      width: 800,
      height: 600,
      symmetries: [],
    };

    expect(getExportBounds(doc, layout, [{ kind: "resource", id: "source" }], "selection")).toEqual({
      x: 72,
      y: 96,
      w: 104,
      h: 132,
    });
    expect(getExportBounds(doc, layout, [{ kind: "edge", id: "flow" }], "selection")).toEqual({
      x: 72,
      y: 96,
      w: 528,
      h: 132,
    });
  });
});

describe("typed diagram exports", () => {
  it("accepts the raster limits at the boundary and rejects excess pixels", () => {
    expect(validateRasterDimensions(RASTER_EXPORT_LIMITS.maxAxisPixels, 1)).toEqual({
      ok: true,
      width: RASTER_EXPORT_LIMITS.maxAxisPixels,
      height: 1,
    });
    expect(validateRasterDimensions(4_096, 4_096)).toEqual({
      ok: true,
      width: 4_096,
      height: 4_096,
    });
    expect(validateRasterDimensions(4_097, 4_096)).toMatchObject({ ok: false });
    expect(validateRasterDimensions(RASTER_EXPORT_LIMITS.maxAxisPixels + 1, 1)).toMatchObject({ ok: false });
  });

  it("rejects DPI-scaled raster dimensions before allocating a canvas", async () => {
    const imageConstructed = vi.fn();
    class LoadedImage {
      width = 0;
      height = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        imageConstructed();
      }
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    const createElement = vi.fn(() => ({ getContext: vi.fn() }));
    vi.stubGlobal("Image", LoadedImage);
    vi.stubGlobal(
      "Blob",
      class TestBlob {
        type = "image/svg+xml";
      },
    );
    vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:svg"), revokeObjectURL: vi.fn() });
    vi.stubGlobal("document", { createElement });
    const args = exportArgs("png");
    args.options.width = 8_192;
    args.options.height = 8_192;
    args.options.dpi = 300;

    const result = await exportDiagramFile(args);

    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(result.error.code).toBe("raster-dimensions");
    expect(imageConstructed).not.toHaveBeenCalled();
    expect(createElement).not.toHaveBeenCalled();
  });

  it("returns a typed source-download failure for the save fallback", () => {
    stubDownload({
      click: vi.fn(() => {
        throw new Error("blocked");
      }),
    });

    const result = downloadTextResult("source", "diagram.dgm");

    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(result.error.code).toBe("download");
  });

  it("returns a typed receipt for the source export fallback", () => {
    stubDownload();

    const result = exportDgmFileResult("source", "diagram");

    expect(result.isOk()).toBe(true);
    if (result.isOk()) expect(result.value).toEqual({ filename: "diagram.dgm", format: "dgm" });
  });

  it("returns a receipt for a successful source download", async () => {
    const download = stubDownload();
    const result = await exportDiagramFile(exportArgs("dgm"));

    expect(result.isOk()).toBe(true);
    if (result.isOk()) expect(result.value).toEqual({ filename: "diagram.dgm", format: "dgm" });
    expect(download.click).toHaveBeenCalledOnce();
    expect(download.revokeObjectURL).toHaveBeenCalledWith("blob:export");
  });

  it("classifies portable SVG preparation failures", async () => {
    stubDownload();
    const args = exportArgs("svg");
    args.getPortableSvg.mockReturnValue(
      errAsync({ code: "catalog-icon-load-failed", message: "icon missing", browserPath: "catalog-icons/x.svg" }),
    );

    const result = await exportDiagramFile(args);

    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(result.error.code).toBe("portable-svg-preparation");
  });

  it("classifies a synchronous portable SVG preparation failure", async () => {
    const args = exportArgs("svg");
    args.getPortableSvg.mockImplementation(() => {
      throw new Error("compiler failed before returning a promise");
    });

    const result = await exportDiagramFile(args);

    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(result.error.code).toBe("portable-svg-preparation");
  });

  it("classifies rasterization image-load failures", async () => {
    class BrokenImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    stubDownload();
    vi.stubGlobal("Image", BrokenImage);

    const result = await exportDiagramFile(exportArgs("png"));

    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(result.error.code).toBe("rasterization");
  });

  it("classifies missing canvas contexts", async () => {
    class LoadedImage {
      width = 10;
      height = 10;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    stubDownload();
    vi.stubGlobal("Image", LoadedImage);
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });

    const result = await exportDiagramFile(exportArgs("png"));

    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(result.error.code).toBe("canvas-context");
  });

  it.each(["null callback", "throwing callback"])("classifies canvas.toBlob %s as encoding failures", async (mode) => {
    class LoadedImage {
      width = 10;
      height = 10;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    const context = { fillRect: vi.fn(), drawImage: vi.fn() };
    stubDownload();
    vi.stubGlobal("Image", LoadedImage);
    vi.stubGlobal("document", {
      createElement: () => ({
        getContext: () => context,
        toBlob: (callback: BlobCallback) => {
          if (mode === "null callback") callback(null);
          else throw new Error("encoder failed");
        },
      }),
    });

    const result = await exportDiagramFile(exportArgs("png"));

    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(result.error.code).toBe("encoding");
  });

  it("classifies blob encoding failures", async () => {
    stubDownload();
    vi.stubGlobal(
      "Blob",
      class BrokenBlob {
        constructor() {
          throw new Error("quota");
        }
      },
    );

    const result = await exportDiagramFile(exportArgs("dgm"));

    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(result.error.code).toBe("encoding");
  });

  it("classifies browser download rejection and still revokes its URL", async () => {
    const download = stubDownload({
      click: vi.fn(() => {
        throw new Error("blocked");
      }),
    });

    const result = await exportDiagramFile(exportArgs("dgm"));

    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(result.error.code).toBe("download");
    expect(download.revokeObjectURL).toHaveBeenCalledWith("blob:export");
  });
});

describe("pure export encoders and selection bounds", () => {
  it("escapes XML attributes and CDATA terminators in toDiagramXml", () => {
    const doc = createEmptyDocument('demo-"1"');
    doc.title = "Edge <A & B>";
    const xml = toDiagramXml(doc, 'diagram demo { note "]]>" }');
    expect(xml).toContain('id="demo-&quot;1&quot;"');
    expect(xml).toContain('title="Edge &lt;A &amp; B&gt;"');
    expect(xml).toContain('<![CDATA[diagram demo { note "]]]]><![CDATA[>" }]]>');
  });

  it("escapes title/source and embeds a strict CSP meta tag in toStandaloneHtml", () => {
    const html = toStandaloneHtml("<script>alert(1)</script>", "<svg><g/></svg>", "a < b & c");
    expect(html).toContain('http-equiv="Content-Security-Policy"');
    expect(html).toContain("default-src 'none'");
    expect(html).toContain("<title>&lt;script&gt;alert(1)&lt;/script&gt;</title>");
    expect(html).toContain("<pre>a &lt; b &amp; c</pre>");
    expect(toStandaloneHtml("Clean", "<svg/>")).not.toContain("<details>");
  });

  it("encodes GIF89a with trailer and handles LZW dictionary reset past 4096 codes", () => {
    // 2x2 RGBA canvas mock
    const pixels = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]);
    const canvas = {
      width: 2,
      height: 2,
      getContext: () => ({ getImageData: () => ({ data: pixels }) }),
    } as unknown as HTMLCanvasElement;

    const encoded = encodeGif(canvas);
    expect(encoded.isOk()).toBe(true);
    if (encoded.isErr()) return;
    const bytes = encoded.value;
    expect(String.fromCharCode(...bytes.slice(0, 6))).toBe("GIF89a");
    expect(bytes.at(-1)).toBe(0x3b);

    // Trigger 4096-code reset in lzwEncode using high-entropy byte pairs.
    const highEntropy = new Uint8Array(12_000);
    for (let index = 0; index < highEntropy.length; index++) {
      highEntropy[index] = (index * 37 + (index >> 4) * 17) & 0xff;
    }
    const compressed = lzwEncode(highEntropy, 8);
    expect(compressed.length).toBeGreaterThan(0);
    expect(lzwEncode(new Uint8Array(0), 8).length).toBeGreaterThan(0);
  });

  it("produces a valid PDF-1.4 wrapper with xref table and DPI-scaled MediaBox", () => {
    const fakeJpeg = btoa("JFIF-DATA");
    const canvas = {
      width: 300,
      height: 150,
      toDataURL: () => `data:image/jpeg;base64,${fakeJpeg}`,
    } as unknown as HTMLCanvasElement;

    const pdfBytes = makeImagePdf(canvas, 150);
    const pdfText = new TextDecoder("latin1").decode(pdfBytes);
    expect(pdfText.startsWith("%PDF-1.4\n")).toBe(true);
    // 300px at 150 dpi = 144pt; 150px at 150 dpi = 72pt.
    expect(pdfText).toContain("/MediaBox [0 0 144 72]");
    expect(pdfText).toContain("xref\n0 6\n");
    expect(pdfText).toContain("%%EOF\n");
  });

  it("collects ancestor groups, descendant resources, connecting edges, and annotations for selection bounds", () => {
    const doc = createEmptyDocument("nested");
    doc.groups = [
      { id: "outer", kind: "logical", label: "Outer", children: ["inner"] },
      { id: "inner", kind: "logical", label: "Inner", parent: "outer", children: ["a", "b"] },
    ];
    doc.resources = [
      { id: "a", type: "cloud-agnostic.server", label: {}, role: "primary", parent: "inner", props: {} },
      { id: "b", type: "cloud-agnostic.server", label: {}, role: "primary", parent: "inner", props: {} },
    ];
    doc.edges = [{ id: "e1", source: "a", target: "b", style: "solid" }];
    doc.annotations = [{ id: "n1", text: "Note", style: "callout" }];

    const byGroup = collectSelectionEntities(doc, [{ kind: "group", id: "outer" }]);
    expect([...byGroup.groups].sort()).toEqual(["inner", "outer"]);
    expect([...byGroup.resources].sort()).toEqual(["a", "b"]);
    expect([...byGroup.edges]).toEqual(["e1"]);

    const byResource = collectSelectionEntities(doc, [
      { kind: "resource", id: "a" },
      { kind: "annotation", id: "n1" },
    ]);
    expect([...byResource.groups].sort()).toEqual(["inner", "outer"]);
    expect([...byResource.resources]).toEqual(["a"]);
    expect([...byResource.annotations]).toEqual(["n1"]);

    const layout: LayoutResult = {
      width: 600,
      height: 400,
      symmetries: [],
      groups: [],
      nodes: [],
      edges: [],
    };
    // A note without a saved position is framed where the renderer draws it, with the export padding.
    const note = resolveAnnotationBounds(doc, layout).n1!;
    expect(getExportBounds(doc, layout, [{ kind: "annotation", id: "n1" }], "selection")).toEqual({
      x: note.x - 24,
      y: note.y - 24,
      w: note.w + 48,
      h: note.h + 48,
    });
  });
});
