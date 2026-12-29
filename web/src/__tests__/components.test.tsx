import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ColorPicker } from "@/components/ColorPicker";
import { CarDetails } from "@/components/CarDetails";
import { GarageModPanel } from "@/components/GarageModPanel";
import { DEFAULT_GARAGE_MODS } from "@/lib/garageMods";
import { Viewer } from "@/components/Viewer";
import type { CarManifest } from "@/lib/library";

describe("Phase 4 UI components", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("ColorPicker manages per-part color selection and reset", () => {
    const onColorChange = vi.fn();
    const onReset = vi.fn();

    render(
      <ColorPicker
        parts={[
          { name: "body", recolorable: true },
          { name: "glass", recolorable: false },
          { name: "wheels", recolorable: false },
        ]}
        selectedColors={{ body: "#1f2328" }}
        onColorChange={onColorChange}
        onReset={onReset}
      />,
    );

    expect(screen.getByText(/Tinting a textured/i)).toBeTruthy();
    const alloyBtn = screen.getByRole("button", { name: /Alloy Jade/i });
    fireEvent.click(alloyBtn);
    expect(onColorChange).toHaveBeenCalledWith("body", "#9fc7b8");

    const resetBtn = screen.getByRole("button", { name: /Reset paint/i });
    fireEvent.click(resetBtn);
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("ColorPicker switches between Default diecast color and Plain white 3D model", () => {
    const onSurfaceModeChange = vi.fn();

    render(
      <ColorPicker
        parts={[{ name: "body", recolorable: true }]}
        selectedColors={{}}
        surfaceMode="diecast"
        onSurfaceModeChange={onSurfaceModeChange}
        onColorChange={vi.fn()}
        onReset={vi.fn()}
      />,
    );

    const whiteBtn = screen.getByRole("button", { name: /Plain white 3D model/i });
    fireEvent.click(whiteBtn);
    expect(onSurfaceModeChange).toHaveBeenCalledWith("white_clay");

    const diecastBtn = screen.getByRole("button", { name: /Default diecast color/i });
    fireEvent.click(diecastBtn);
    expect(onSurfaceModeChange).toHaveBeenCalledWith("diecast");
  });

  it("ColorPicker labels single recolorable part as 'Tint whole model'", () => {
    render(
      <ColorPicker
        parts={[{ name: "model", recolorable: true }]}
        selectedColors={{}}
        onColorChange={vi.fn()}
        onReset={vi.fn()}
      />,
    );
    expect(screen.getByText(/Tint whole model/i)).toBeTruthy();
  });

  it("Viewer shows no-model state with cloud generate guidance when glbUrl is null", () => {
    render(<Viewer glbUrl={null} parts={[]} selectedColors={{}} carName="Twin Mill" />);
    expect(screen.getByText(/No 3D mesh built yet/i)).toBeTruthy();
    expect(screen.getByText(/Twin Mill/i)).toBeTruthy();
  });

  it("Viewer disposes WebGL resources on unmount", async () => {
    const disposeSpy = vi.fn();
    const geomDispose = vi.fn();
    const matDispose = vi.fn();
    const texDispose = vi.fn();

    const { unmount } = render(
      <Viewer
        glbUrl="/api/models/test/glb"
        parts={[{ name: "body", recolorable: true }]}
        selectedColors={{}}
        carName="Test Car"
        _testDisposeHooks={{
          onRendererDispose: disposeSpy,
          onGeometryDispose: geomDispose,
          onMaterialDispose: matDispose,
          onTextureDispose: texDispose,
        }}
      />,
    );

    unmount();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
  });

  it("CarDetails renders plain text metadata and attribution link", () => {
    const manifest: CarManifest = {
      schemaVersion: 1,
      slug: "the-dark-knight-batmobile",
      name: "The Dark Knight Batmobile",
      casting: "Tumbler",
      modelNumber: "JJL13-N7C5",
      dimensionsMm: { length: 81.75, width: 37.78, height: 20.53 },
      parts: [{ name: "body", recolorable: true }],
      glbPath: "model.glb",
      sourcePhotoCount: 0,
      createdAt: "2026-12-26T00:00:00Z",
    };

    render(
      <CarDetails
        manifest={manifest}
        wiki={{
          title: "The Dark Knight Batmobile",
          name: "The Dark Knight Batmobile",
          series: "Batman",
          modelNumber: "JJL13-N7C5",
          color: "Matte Black",
          wheelType: "OR6SP",
          year: "2026",
          designer: "Hot Wheels",
          summary: "Armored Tumbler casting.",
          thumbnailUrl: null,
          sourceUrl: "https://hotwheels.fandom.com/wiki/The_Dark_Knight_Batmobile",
          attribution: "Source: Hot Wheels Wiki (Fandom), licensed under CC BY-SA.",
        }}
      />,
    );

    expect(screen.getByText(/JJL13-N7C5/)).toBeTruthy();
    expect(screen.getByText(/81.75/)).toBeTruthy();
    const link = screen.getByRole("link", { name: /Hot Wheels Wiki/i });
    expect(link.getAttribute("href")).toContain("hotwheels.fandom.com");
  });

  it("GarageModPanel lets users switch livery presets, rim color, and export GLB", () => {
    const onChange = vi.fn();
    const onExportGlb = vi.fn();

    render(
      <GarageModPanel
        mods={{ ...DEFAULT_GARAGE_MODS, liveryPreset: "kn_drift" }}
        onChange={onChange}
        onExportGlb={onExportGlb}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Clean OEM/i }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ liveryPreset: "clean" }));

    fireEvent.click(screen.getByRole("button", { name: /Bronze JDM/i }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ rimColorHex: "#9e7748" }));

    fireEvent.change(screen.getByLabelText(/Door \/ badge lettering/i), { target: { value: "MAXIMA" } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ customDecalText: "MAXIMA" }));

    fireEvent.click(screen.getByRole("button", { name: /Download modded \.glb/i }));
    expect(onExportGlb).toHaveBeenCalledTimes(1);
  });
});
