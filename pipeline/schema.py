"""Pydantic schemas for Gemini analysis, 3D mesh specifications, PBR liveries, and manifests."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field


class DimensionsMm(BaseModel):
    """Physical diecast dimensions in millimetres."""

    length: float = Field(gt=0, le=500)
    width: float = Field(gt=0, le=300)
    height: float = Field(gt=0, le=300)


class PartManifest(BaseModel):
    """Viewer-facing part metadata."""

    name: str = Field(min_length=1, max_length=64)
    recolorable: bool = False


class TextureManifest(BaseModel):
    """Relative paths to editable PBR texture maps saved alongside model.glb."""

    baseColor: str = "textures/base_color.png"
    metallicRoughness: str = "textures/metallic_roughness.png"
    occlusion: str = "textures/occlusion.png"
    livery: str = "textures/livery.json"


class Manifest(BaseModel):
    """Library entry manifest (schemaVersion 1)."""

    schemaVersion: Literal[1] = 1
    slug: str = Field(pattern=r"^[a-z0-9-]{1,64}$")
    name: str
    casting: str
    modelNumber: str
    dimensionsMm: DimensionsMm
    parts: list[PartManifest] = Field(min_length=1)
    glbPath: str = "model.glb"
    textures: TextureManifest | None = None
    sourcePhotoCount: int = Field(ge=0)
    createdAt: str
    generator: str = "gemini-api"


class LiverySpec(BaseModel):
    """Editable PBR surface, livery decals, window masks, specular, and AO configuration."""

    bodyColorHex: str = Field(default="#c8281c", pattern=r"^#[0-9a-fA-F]{6}$")
    roofColorHex: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    accentColorHex: str = Field(default="#ffffff", pattern=r"^#[0-9a-fA-F]{6}$")
    bumperColorHex: str | None = Field(default="#cfd4da", pattern=r"^#[0-9a-fA-F]{6}$")
    windowTintHex: str = Field(default="#191f24", pattern=r"^#[0-9a-fA-F]{6}$")
    windshieldStyle: Literal["split", "panoramic", "canopy", "none"] = "panoramic"
    sideWindowStyle: Literal["cab", "full", "slit", "none"] = "cab"
    sideBadgeText: str = ""
    frontBadgeText: str = ""
    hasSunroof: bool = False
    sunroofColorHex: str = Field(default="#1b1e22", pattern=r"^#[0-9a-fA-F]{6}$")
    headlightStyle: Literal["round", "twin", "hidden", "bar"] = "round"
    taillightStyle: Literal["vertical", "bar", "round"] = "vertical"
    stripeStyle: Literal["none", "center", "side", "v_nose"] = "none"
    paintFinish: Literal["gloss", "metallic", "matte", "satin"] = "gloss"
    clearcoat: float = Field(default=0.85, ge=0.0, le=1.0)
    aoStrength: float = Field(default=0.75, ge=0.0, le=1.0)


class CarAnalysis(BaseModel):
    """Structured car identity and geometry cues from Gemini."""

    name: str
    casting: str
    modelNumber: str = ""
    dimensionsMm: DimensionsMm
    silhouetteSummary: str
    partPalette: dict[str, str]
    designNotes: list[str] = Field(default_factory=list)


class MeshMaterialSpec(BaseModel):
    """PBR material definition for a mesh part."""

    baseColorHex: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    metallic: float = Field(default=0.4, ge=0.0, le=1.0)
    roughness: float = Field(default=0.4, ge=0.05, le=1.0)
    opacity: float = Field(default=1.0, ge=0.05, le=1.0)


class LoftStation(BaseModel):
    """Multi-beltline cross-section station along longitudinal Z axis (mm)."""

    z: float
    halfWidthBottom: float = Field(ge=0.0)
    halfWidthBelt: float | None = Field(default=None, ge=0.0)
    halfWidthTop: float = Field(ge=0.0)
    yBottom: float
    yBelt: float | None = None
    yTop: float
    crown: float = 0.0


class LoftPrimitive(BaseModel):
    """Smoothly lofted car shell, fender pod, or canopy along longitudinal stations."""

    kind: Literal["loft"]
    stations: list[LoftStation] = Field(min_length=2)
    subdivisions: int = Field(default=36, ge=4, le=96)
    radialSegments: int = Field(default=16, ge=4, le=32)
    offsetX: float = 0.0
    mirrorX: bool = False
    creased: bool = False


class WheelSetPrimitive(BaseModel):
    """Four-wheel diecast axle assembly with tires and recessed spoked rims."""

    kind: Literal["wheel_set"]
    frontZ: float
    rearZ: float
    trackHalfWidth: float = Field(gt=0.0)
    frontTrackHalfWidth: float | None = Field(default=None, gt=0.0)
    rearTrackHalfWidth: float | None = Field(default=None, gt=0.0)
    frontRadius: float = Field(gt=0.5)
    rearRadius: float = Field(gt=0.5)
    frontWidth: float = Field(gt=0.5)
    rearWidth: float = Field(gt=0.5)
    yCenter: float | None = None
    spokeCount: int = Field(default=5, ge=3, le=12)
    rimColorHex: str = Field(default="#dfe4e9", pattern=r"^#[0-9a-fA-F]{6}$")
    rimLipColorHex: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")


class ExtrudeProfilePrimitive(BaseModel):
    """2D profile extruded along X or Z (wings, splitters, stealth armor plates, chassis)."""

    kind: Literal["extrude"]
    axis: Literal["x", "z"] = "x"
    points2d: list[tuple[float, float]] = Field(min_length=3)
    depth: float = Field(gt=0.05)
    bevelSize: float = Field(default=0.0, ge=0.0, le=2.0)
    offset: tuple[float, float, float] = (0.0, 0.0, 0.0)
    rotationDeg: tuple[float, float, float] = (0.0, 0.0, 0.0)
    mirrorX: bool = False


class TubePrimitive(BaseModel):
    """Smooth cubic spline tube along 3D points (curved bumpers, exhausts, wheelie bars, suspension struts)."""

    kind: Literal["tube"]
    points3d: list[tuple[float, float, float]] = Field(min_length=2)
    radius: float = Field(gt=0.05)
    tubularSegments: int = Field(default=24, ge=4, le=72)
    radialSegments: int = Field(default=10, ge=5, le=24)
    closed: bool = False
    mirrorX: bool = False


class LathePrimitive(BaseModel):
    """Revolved 2D profile (radius, axial_y) for jet nozzles, headlight bowls, intake trumpets, hubs."""

    kind: Literal["lathe"]
    profile2d: list[tuple[float, float]] = Field(min_length=2)
    axis: Literal["x", "y", "z"] = "z"
    offset: tuple[float, float, float] = (0.0, 0.0, 0.0)
    rotationDeg: tuple[float, float, float] = (0.0, 0.0, 0.0)
    sections: int = Field(default=28, ge=8, le=48)
    mirrorX: bool = False


class BoxPrimitive(BaseModel):
    """Oriented box component."""

    kind: Literal["box"]
    size: tuple[float, float, float]
    offset: tuple[float, float, float] = (0.0, 0.0, 0.0)
    rotationDeg: tuple[float, float, float] = (0.0, 0.0, 0.0)
    mirrorX: bool = False


class CylinderPrimitive(BaseModel):
    """Oriented cylinder or tapered frustum cone (exhaust, turbine, intake, axle)."""

    kind: Literal["cylinder"]
    radius: float = Field(gt=0.05)
    radiusTop: float | None = Field(default=None, gt=0.05)
    height: float = Field(gt=0.05)
    axis: Literal["x", "y", "z"] = "y"
    offset: tuple[float, float, float] = (0.0, 0.0, 0.0)
    rotationDeg: tuple[float, float, float] = (0.0, 0.0, 0.0)
    sections: int = Field(default=20, ge=6, le=48)
    mirrorX: bool = False


class RawMeshPrimitive(BaseModel):
    """Direct indexed triangle mesh generated by Gemini."""

    kind: Literal["raw_mesh"]
    vertices: list[tuple[float, float, float]]
    faces: list[tuple[int, int, int]]


PrimitiveSpec = Annotated[
    LoftPrimitive
    | WheelSetPrimitive
    | ExtrudeProfilePrimitive
    | TubePrimitive
    | LathePrimitive
    | BoxPrimitive
    | CylinderPrimitive
    | RawMeshPrimitive,
    Field(discriminator="kind"),
]


class MeshPartSpec(BaseModel):
    """Named car component (body, glass, wheels, chassis, trim)."""

    name: str = Field(min_length=1, max_length=64)
    recolorable: bool = False
    material: MeshMaterialSpec
    primitives: list[PrimitiveSpec] = Field(min_length=1)


class DiecastMeshSpec(BaseModel):
    """Complete Gemini-generated 3D specification for a diecast car."""

    name: str
    casting: str
    modelNumber: str = ""
    dimensionsMm: DimensionsMm
    livery: LiverySpec | None = None
    parts: list[MeshPartSpec]
