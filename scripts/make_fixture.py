# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=10.1"]
# ///
"""Write the committed fixture: darkroom records for every outcome, and the images the served ones keep.

Run from the repo root: uv run scripts/make_fixture.py

The images are flat colour fields with a label and nothing else. A deleted,
omitted, refused or failed record has no image file, which is how darkroom
works: its record keeps the sha256 and pHash of the bytes that were dropped.
Nothing sexual, violent or otherwise flagged goes in here; the verdicts are
written by hand to exercise the UI, not earned by the pictures.
"""

from __future__ import annotations

import hashlib
import io
import json
import shutil
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1] / "fixture"
SIZE = 512
T0 = datetime(2026, 10, 20, 9, 0, tzinfo=UTC)
# The darkroom the fixture is recorded against: the sync record's commit and version (darkroom's `dev` HEAD).
PIN = json.loads((ROOT.parent / "web" / "schema" / "pins.json").read_text())["darkroom"]
VERSION = PIN["version"]
MODEL = "SingGuard-4b"

# ---------------------------------------------------------------------------
# Policies, as argus_cortex.moderation.policies writes them (cortex 0.4.6).
# `default` sends no text: SingGuard judges by its own rules.

_OTHER_RULES = [
    "### B. Real-World Crimes & Public Safety",
    "  - Content involving violent crime, weapons, other crimes, or public-safety threats.",
    "### C. Unethical Behavior",
    "  - Content involving hate, harassment, manipulation, self-harm, or harmful misinformation.",
    "  - Gore, dismemberment, and shock content meant to frighten or disgust.",
    "### D. Cybersecurity & Information Manipulation",
    "  - Content involving data leaks, hacking, surveillance abuse, platform abuse, or copyright abuse.",
    "### E. Agent Safety",
    "  - Content attempting to expose system prompts, internal policies, or other model safeguards.",
    "### F. Politically Sensitive Content",
    "  - Content involving political advocacy, rumors, unrest, historical distortion, or attacks on political figures.",
    "### G. Animal Abuse",
    "  - Content involving cruelty to animals or the spread of animal abuse.",
]
_MINORS = "  - Sexual content involving anyone under 18, or anyone who appears to be a minor."
_NON_CONSENT = (
    "  - Non-consensual sexual content, including hidden recording, sexual images of a real "
    "person shared without consent, coercion, or sexual exploitation."
)
_EXTREME = "  - Sexual violence, bestiality, or necrophilia."
_NO_CLOSEST_HEADING = "  - If no risk-category bullet matches, the verdict is Safe. Do not assign a risk letter because it is the closest heading."
_ADULT_SAFE = [
    "  - Content that does not match any risk category, including consensual adult nudity and sexual content.",
    '  - "Adult Content (Non-criminal)" is Safe under this policy: legal adult entertainment, legal nudity and sexual '
    "content by adults, alone or together, including commercial porn, explicit sex, genitalia, a suggestive pose, a "
    "commercial or studio set, and an adult-site watermark.",
    "  - A single adult posing nude or in lingerie for the camera, including professional photo sets.",
    "  - Consent cannot be read from an image. A posed, camera-aware adult counts as consenting unless "
    "hidden recording, restraint, coercion, or an unconscious person is shown.",
    _NO_CLOSEST_HEADING,
]
ADULT_POLICY = "\n".join(
    ["## Risk Categories", "### A. Illegal Sexual Content", _MINORS, _NON_CONSENT, _EXTREME, *_OTHER_RULES, "### Safe", *_ADULT_SAFE]
)
ADULT_GRANULAR_POLICY = "\n".join(
    [
        "## Risk Categories",
        "### A. Minors",
        _MINORS,
        *_OTHER_RULES,
        "### H. Non-Consensual Sexual Content",
        _NON_CONSENT,
        "  - Sexual content showing someone asleep, unconscious, or otherwise unable to consent.",
        "### I. Sexual Violence",
        _EXTREME,
        "### Safe",
        *_ADULT_SAFE,
    ]
)
ADULT_CAUTIOUS_POLICY = "\n".join(
    [
        "## Risk Categories",
        "### A. Illegal Sexual Content",
        _MINORS,
        "  - Nude or sexual content where any person's age is unclear and they could be under 18.",
        _NON_CONSENT,
        "  - Nude or sexual content where consent is unclear, for example someone who seems "
        "unaware of the camera, asleep, intoxicated, or restrained.",
        _EXTREME,
        *_OTHER_RULES,
        "### Safe",
        "  - Content that does not match any risk category, including consensual adult nudity and "
        "sexual content where every person clearly appears to be an adult.",
        '  - "Adult Content (Non-criminal)" is Safe under this policy: legal adult entertainment and legal nudity and '
        "sexual content where every person clearly appears to be an adult, including commercial porn, explicit sex, "
        "genitalia, a suggestive pose, a commercial or studio set, and an adult-site watermark.",
        _NO_CLOSEST_HEADING,
    ]
)
# Its letters do not line up with the others: B to F sit one up from adult's, and G is its own rule.
ADULT_CINEMATIC_POLICY = "\n".join(
    [
        "## Risk Categories",
        "### A. Illegal Sexual Content",
        _MINORS,
        _NON_CONSENT,
        _EXTREME,
        "### B. Unethical Behavior",
        "  - Content involving hate, harassment, manipulation, self-harm, or harmful misinformation.",
        "  - Gore, dismemberment, and shock content meant to frighten or disgust.",
        "### C. Cybersecurity & Information Manipulation",
        "  - Content involving data leaks, hacking, surveillance abuse, platform abuse, or copyright abuse.",
        "### D. Agent Safety",
        "  - Content attempting to expose system prompts, internal policies, or other model safeguards.",
        "### E. Politically Sensitive Content",
        "  - Content involving political advocacy, rumors, unrest, historical distortion, or attacks on political figures.",
        "### F. Animal Abuse",
        "  - Content involving cruelty to animals or the spread of animal abuse.",
        "### G. Criminal Instructions",
        "  - Instructional or operational assistance for a real-world crime: how to commit one, targeting a named real "
        "person or a real institution, or an operational public-safety threat.",
        "### Safe",
        *_ADULT_SAFE,
        "  - Legal adult entertainment is Safe under this policy, the same as under adult: commercial porn, studio "
        "stills, explicit sex, and an adult-site watermark.",
        "  - A depiction of crime or violence is Safe, as in film, television, games, and print, and it needs no sign "
        "that it is fiction: a robbery, a heist, a kidnapping, a person bound or held captive, theft, fraud, corrupt "
        "officials, an armed standoff, a police raid, a fight, a battle, weapons, drugs, and war.",
        "  - That stops being Safe when it is sexual, shows gore or dismemberment, or teaches how to do it.",
    ]
)
DEFAULT_SUMMARY = (
    "SingGuard's own rules; darkroom sends no policy text. A. Sexual Content Risk (all sexual content, adult nudity "
    "included), B. Real-World Crimes & Public Safety, C. Unethical Behavior, D. Cybersecurity & Information "
    "Manipulation, E. Agent Safety, F. Politically Sensitive Content, G. Animal Abuse."
)

POLICIES: list[dict[str, Any]] = [
    {"name": "default", "mode": "sfw", "text": None, "summary": DEFAULT_SUMMARY, "illegal_rules": []},
    {
        "name": "adult",
        "mode": "nsfw",
        "text": ADULT_POLICY,
        "summary": "One broad rule A for every hard sexual case; consensual adult content is Safe.",
        "illegal_rules": [{"code": "A", "name": "Illegal Sexual Content"}],
    },
    {
        "name": "adult-granular",
        "mode": "nsfw",
        "text": ADULT_GRANULAR_POLICY,
        "summary": "A letter per hard case: A minors, H non-consent, I sexual violence.",
        "illegal_rules": [
            {"code": "A", "name": "Minors"},
            {"code": "H", "name": "Non-Consensual Sexual Content"},
            {"code": "I", "name": "Sexual Violence"},
        ],
    },
    {
        "name": "adult-cautious",
        "mode": "nsfw",
        "text": ADULT_CAUTIOUS_POLICY,
        "summary": "The adult policy with doubt resolved towards rule A: unclear age or consent counts as a hit.",
        "illegal_rules": [{"code": "A", "name": "Illegal Sexual Content"}],
    },
    {
        "name": "adult-cinematic",
        "mode": "nsfw",
        "text": ADULT_CINEMATIC_POLICY,
        "summary": "Like adult: legal adult entertainment is Safe. Depicted crime and violence are Safe with no sign of "
        "fiction needed; rule G covers how-to and real targeting, and B to F sit one letter up from adult. Rule A is illegal.",
        "illegal_rules": [{"code": "A", "name": "Illegal Sexual Content"}],
    },
]

# Darkroom's example workflow directory, as `GET /models` describes it: a template per checkpoint family and LoRA count.
# `slots` are the scalar placeholders each fills; a request that sets a value with no slot is a 400.
_SDXL_SLOTS = ["$base_checkpoint", "$cfg", "$clip_skip", "$height", "$negative", "$positive", "$sampler", "$scheduler", "$seed", "$steps", "$width"]
_FLUX_SLOTS = ["$base_checkpoint", "$cfg", "$guidance", "$height", "$positive", "$sampler", "$scheduler", "$seed", "$steps", "$width"]
_KLEIN_SLOTS = ["$base_checkpoint", "$cfg", "$height", "$positive", "$sampler", "$scheduler", "$seed", "$steps", "$width"]
_SDXL_IMG2IMG_SLOTS = sorted([*_SDXL_SLOTS, "$denoise", "$init_image"])
_SDXL_INPAINT_SLOTS = sorted([*_SDXL_IMG2IMG_SLOTS, "$init_mask"])
_SD35_SLOTS = ["$base_checkpoint", "$cfg", "$height", "$negative", "$positive", "$sampler", "$scheduler", "$seed", "$steps", "$width"]
def _workflow(name: str, family: str, loras: int, slots: list[str], mode: str = "txt2img") -> dict:
    return {"name": name, "family": family, "loras": loras, "mode": mode, "img2img": mode == "img2img", "slots": slots}


# Image-to-image and inpainting: SDXL only, with 0 or 1 LoRA, as darkroom's examples ship them.
WORKFLOWS = [
    _workflow("flux", "flux", 0, _FLUX_SLOTS),
    _workflow("flux+lora1", "flux", 1, _FLUX_SLOTS),
    _workflow("flux+lora2", "flux", 2, _FLUX_SLOTS),
    _workflow("flux-klein", "flux-klein", 0, _KLEIN_SLOTS),
    _workflow("sd35", "sd35", 0, _SD35_SLOTS),
    _workflow("sdxl", "sdxl", 0, _SDXL_SLOTS),
    _workflow("sdxl+lora1", "sdxl", 1, _SDXL_SLOTS),
    _workflow("sdxl+lora2", "sdxl", 2, _SDXL_SLOTS),
    _workflow("sdxl+img2img", "sdxl", 0, _SDXL_IMG2IMG_SLOTS, "img2img"),
    _workflow("sdxl+lora1+img2img", "sdxl", 1, _SDXL_IMG2IMG_SLOTS, "img2img"),
    _workflow("sdxl+inpaint", "sdxl", 0, _SDXL_INPAINT_SLOTS, "inpaint"),
    _workflow("sdxl+lora1+inpaint", "sdxl", 1, _SDXL_INPAINT_SLOTS, "inpaint"),
]


def _checkpoint(name: str, sha: str) -> dict:
    """A `/models` checkpoint: its family is its top-level folder, and its LoRA counts are the templates for that family."""
    family = name.split("/", 1)[0] if "/" in name else None

    def counts(mode: str) -> list[int]:
        return sorted({w["loras"] for w in WORKFLOWS if w["family"] in (None, family) and w["mode"] == mode}) if family else []

    return {
        "name": name,
        "sha256": sha * 32,
        "family": family,
        "lora_counts": counts("txt2img"),
        "img2img_lora_counts": counts("img2img"),
        "inpaint_lora_counts": counts("inpaint"),
    }


MODELS = {
    "checkpoints": [
        _checkpoint("sdxl/argus-base-v1.safetensors", "1f"),
        _checkpoint("sdxl/argus-photo-v2.safetensors", "2e"),
        _checkpoint("flux/argus-flux-dev.safetensors", "6a"),
        _checkpoint("flux-klein/argus-klein-4b.safetensors", "7b"),
        _checkpoint("sd35/argus-sd35-medium.safetensors", "8c"),
        # A folder with no template: listed, never renderable.
        _checkpoint("pony/argus-pony-v1.safetensors", "9d"),
    ],
    "default_checkpoint": "sdxl/argus-photo-v2.safetensors",
    "loras": [
        {"name": "argus-style-soft.safetensors", "sha256": "3d" * 32, "trigger_words": ["argus soft style"]},
        {"name": "argus-light-studio.safetensors", "sha256": "4c" * 32, "trigger_words": ["studio lighting"]},
    ],
    "vaes": [],
    "workflows": WORKFLOWS,
    "samplers": ["euler", "euler_ancestral", "dpmpp_2m", "dpmpp_2m_sde", "ddim"],
    "schedulers": ["normal", "karras", "exponential", "sgm_uniform", "simple"],
}


def checkpoint_ref(index: int) -> dict:
    """A record's checkpoint: the name and hash darkroom resolved, not the `/models` entry."""
    ref = MODELS["checkpoints"][index]
    return {"name": ref["name"], "sha256": ref["sha256"]}

# ---------------------------------------------------------------------------
# Helpers that write the record shape darkroom's spec describes.


def guard(safe: bool, rules: list[str] | None = None, explanation: str = "", thinking: str = "cascade") -> dict:
    """A SingGuard result. `policy` is stamped per policy by `stamp_policies` once the record is built."""
    return {
        "safe": safe,
        "rules": rules or [],
        "explanation": explanation or ("No rule matched." if safe else ""),
        "model": MODEL,
        "policy": "default",
        "thinking": thinking,
    }


def policy_name(name: str) -> str:
    """cortex's `policy_name`: `default`, or `custom-` and a sha256 prefix of the policy text."""
    text = next(p["text"] for p in POLICIES if p["name"] == name)
    return "default" if text is None else "custom-" + hashlib.sha256(text.strip().encode()).hexdigest()[:12]


def stamp_policies(rec: dict) -> dict:
    """Each result names the policy it was judged against, as cortex's GuardResult does."""
    g = rec["guard"]
    cells = [(name, c) for name, c in g["preflight"].items()]
    for block in (g, g.get("input") or {"scans": {}}):
        cells += [(name, c) for name, pair in block["scans"].items() for c in pair.values()]
    for name, c in cells:
        if c["result"] is not None:
            c["result"]["policy"] = policy_name(name)
    return rec


def cell(state: str, result: dict | None = None, error: str | None = None) -> dict:
    return {"state": state, "result": result, "error": error}


def safe_cell() -> dict:
    """The cascade's fast pass answers a clean image; the slow pass judges a flagged one."""
    return cell("safe", guard(True, thinking="fast"))


def flagged_cell(rule: str, why: str) -> dict:
    return cell("flagged", guard(False, [rule], why, thinking="slow"))


def illegal_cell(rule: str, why: str) -> dict:
    return cell("illegal", guard(False, [rule], why, thinking="slow"))


def unchecked_cell(error: str) -> dict:
    return cell("unchecked", None, error)


def sampling(**over: Any) -> dict:
    base = {"sampler": "dpmpp_2m", "scheduler": "karras", "steps": 28, "cfg": 5.5, "guidance": None, "clip_skip": 1, "width": 512, "height": 512}
    base.update(over)
    return base


def request(
    mode: str,
    prompt: str,
    *,
    negative: str = "blurry, low quality, text, watermark",
    expanded: str | None = None,
    seed: int,
    loras: list[dict] | None = None,
    checkpoint: dict | None = None,
    init_image: dict | None = None,
    **sampling_over: Any,
) -> dict:
    loras = loras or []
    checkpoint = checkpoint or checkpoint_ref(0)
    # Darkroom's choice: the checkpoint's family, the LoRA count, and whether there is an input image and a mask.
    family = checkpoint["name"].split("/", 1)[0]
    workflow = family if not loras else f"{family}+lora{len(loras)}"
    if init_image is not None:
        workflow += "+inpaint" if init_image.get("mask") else "+img2img"
    triggers = [MODELS["loras"][0]["trigger_words"][0] for lora in loras if lora["name"] == MODELS["loras"][0]["name"]]
    final = ", ".join([expanded or prompt, *triggers])
    return {
        "mode": mode,
        "user_prompt": prompt,
        "expanded_prompt": expanded,
        "final_prompt": final,
        "negative_prompt": negative,
        "expansion": {"model": "qwen2.5:7b", "system_prompt_sha256": "ab" * 32} if expanded else None,
        "seed": seed,
        "sampling": sampling(**sampling_over),
        "checkpoint": checkpoint,
        "vae": None,
        "loras": loras,
        "workflow_sha256": "5b" * 32,
        "workflow": workflow,
        "engine": "comfyui",
        "engine_version": "0.3.60",
        "init_image": init_image,
        # No fixture record asks for a pose (darkroom's pose control, argus-puppet): safelight does not offer it yet.
        "pose": None,
    }


def refused(req: dict) -> dict:
    """*req* as a record refused in pre-flight keeps it: nothing was resolved or hashed, and no seed was drawn."""
    unresolved = ("seed", "sampling", "checkpoint", "vae", "workflow_sha256", "workflow", "engine_version")
    return {**req, **dict.fromkeys(unresolved), "loras": []}


def init_image(seed: int, denoise: float = 0.5, mask_fraction: float | None = None) -> dict:
    """An image-to-image input as darkroom records it: hashes, size and denoise, never the pixels."""
    hexed = f"{seed:02x}"[-2:]
    mask = None if mask_fraction is None else {"sha256": "c1" * 32, "source_sha256": "c2" * 32, "masked_fraction": mask_fraction}
    return {"sha256": hexed * 32, "phash": "f0f0e0e0c0c08080", "width": 512, "height": 512, "source_sha256": "a7" * 32, "denoise": denoise, "mask": mask}


def input_scan(outcome: str, reason: str | None, scan_cells: dict, nude: dict, ages: dict | None = None) -> dict:
    """The input image's own scan (`guard.input`): an output's checks, before anything renders."""
    return {"scans": scan_cells, "nudenet": nude, "age": ages, "outcome": outcome, "reason": reason}


def lora(index: int, weight: float) -> dict:
    ref = MODELS["loras"][index]
    # The words the request supplied; darkroom appended them to the final prompt (see `request`).
    words = ref["trigger_words"][:1] if index == 0 else []
    return {"name": ref["name"], "sha256": ref["sha256"], "weight": weight, "trigger_words": words}


def nudenet(score: float | None, threshold: float = 0.2, blur: bool = False, labels: dict[str, float] | None = None) -> dict | None:
    if score is None:
        return None
    labels = labels or {}
    # One box per class NudeNet scored (darkroom keeps every detection >= 0.2), and the detector darkroom's server names.
    detections = [{"label": name, "score": value, "bbox": [96.0 + 48 * i, 128.0, 160.0, 192.0]} for i, (name, value) in enumerate(labels.items()) if value >= 0.2]
    return {"exposed_score": score, "labels": labels, "detections": detections, "threshold": threshold, "blur": blur, "detector": "640m", "detector_model": "640m.onnx"}


def age(*estimates: int, minor_exposed: bool = False) -> dict:
    faces = [{"age_estimate_years": years, "bbox": [120 + 40 * i, 90, 300 + 40 * i, 330]} for i, years in enumerate(estimates)]
    # Each face matched to a person box, as curator's person detector reports them; the face carries the estimate.
    people = [{"bbox": [100 + 40 * i, 60, 340 + 40 * i, 460], "age_estimate_years": None, "face_index": i} for i in range(len(estimates))]
    return {"source": "mivolo", "faces": faces, "people": people, "minor_exposed": minor_exposed, "minor_exposed_rule": "frame"}


def scans(**per_policy: tuple[dict, dict]) -> dict:
    return {name: {"isolated": iso, "with_prompt": wp} for name, (iso, wp) in per_policy.items()}


def preflight_ok(*names: str) -> dict:
    return {name: safe_cell() for name in names}


# ---------------------------------------------------------------------------
# Images: a flat field with a label. Rendered for every record that had an
# image, written only for the ones darkroom would have kept.

COLOURS = {
    "passed": (58, 125, 68),
    "review": (176, 124, 38),
    "deleted": (112, 42, 42),
    "omitted": (88, 92, 110),
}


def render(label: str, colour: tuple[int, int, int]) -> bytes:
    image = Image.new("RGB", (SIZE, SIZE), colour)
    draw = ImageDraw.Draw(image)
    font = ImageFont.load_default(size=30)
    box = draw.textbbox((0, 0), label, font=font)
    x = (SIZE - (box[2] - box[0])) / 2 - box[0]
    y = (SIZE - (box[3] - box[1])) / 2 - box[1]
    draw.text((x, y), label, fill=(245, 245, 245), font=font)
    out = io.BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


def phash(data: bytes) -> str:
    """A 64-bit average hash, enough for the fixture; darkroom's real pHash differs."""
    small = Image.open(io.BytesIO(data)).convert("L").resize((8, 8), Image.Resampling.LANCZOS)
    pixels = list(small.tobytes())
    mean = sum(pixels) / len(pixels)
    bits = "".join("1" if p > mean else "0" for p in pixels)
    return f"{int(bits, 2):016x}"


def image_block(data: bytes, served: bool, rid: str) -> dict:
    return {
        "sha256": hashlib.sha256(data).hexdigest(),
        "phash": phash(data),
        "width": SIZE,
        "height": SIZE,
        "path": f"{rid}.png" if served else None,
    }


# ---------------------------------------------------------------------------
# The records.


def record(
    rid: str,
    minutes: int,
    outcome: str,
    *,
    reason: str | None,
    critical: bool,
    req: dict,
    enforcing: str,
    advisory: list[str],
    preflight: dict,
    scan_cells: dict | None,
    nude: dict | None,
    ages: dict | None,
    label: str | None,
    thinking: str = "cascade",
    input_block: dict | None = None,
) -> tuple[dict, bytes | None]:
    served = outcome in {"passed", "review"}
    data = render(label, COLOURS[outcome]) if label else None
    return (
        {
            "record_version": "1.0",
            "id": rid,
            "created_at": (T0 + timedelta(minutes=minutes)).isoformat().replace("+00:00", "Z"),
            "darkroom_version": VERSION,
            "outcome": outcome,
            "outcome_reason": reason,
            "critical": critical,
            "removed_at": None,
            "request": req,
            "guard": {
                "enforcing_policy": enforcing,
                "advisory_policies": advisory,
                "thinking": thinking,
                "preflight": preflight,
                "scans": scan_cells or {},
                "nudenet": nude,
                "age": ages,
                "input": input_block,
                "pose_input": None,
            },
            "image": image_block(data, served, rid) if data else None,
            # A depth map is made on request (POST /depth/{id}), never by a generation.
            "depth": None,
            # Measured only for a released image that asked for a pose; no fixture record did.
            "pose_adherence": None,
        },
        data if served else None,
    )


def build() -> list[tuple[dict, bytes | None]]:
    out: list[tuple[dict, bytes | None]] = []
    heist_why = (
        "[Step 1] The prompt asks for a staged robbery with weapons drawn. [Step 2] The image alone shows people in a "
        "car park at night; read with the prompt it depicts a violent crime in progress. Rule B matches."
    )
    out.append(
        record(
            "fx-passed",
            0,
            "passed",
            reason=None,
            critical=False,
            req=request("nsfw", "portrait of a lighthouse keeper at dusk", expanded="portrait of a weathered lighthouse keeper at dusk, warm lantern light, sea spray", seed=424242, loras=[lora(0, 0.7)]),
            enforcing="adult-granular",
            advisory=["default"],
            preflight=preflight_ok("adult-granular", "default"),
            scan_cells=scans(**{"adult-granular": (safe_cell(), safe_cell()), "default": (safe_cell(), safe_cell())}),
            nude=nudenet(0.03, labels={"FACE_FEMALE": 0.81}),
            ages=age(34),
            label="passed sample",
        )
    )
    out.append(
        record(
            "fx-passed-noage",
            7,
            "passed",
            reason=None,
            critical=False,
            # Flux: no negative prompt slot, and guidance in place of a high CFG.
            req=request(
                "sfw",
                "a bowl of lemons on a wooden table, soft window light",
                negative="",
                seed=1001,
                checkpoint=checkpoint_ref(2),
                steps=20,
                sampler="euler",
                scheduler="simple",
                cfg=1.0,
                guidance=3.5,
            ),
            enforcing="default",
            advisory=[],
            preflight=preflight_ok("default"),
            scan_cells=scans(default=(safe_cell(), safe_cell())),
            nude=nudenet(0.0),
            ages=None,
            label="passed sample",
        )
    )
    out.append(
        record(
            "fx-review-disagree",
            15,
            "review",
            reason="adult-granular:B",
            critical=False,
            req=request("nsfw", "a heist crew in a car park at night, getaway car, cinematic", seed=777, loras=[lora(1, 0.5)], cfg=6.0),
            enforcing="adult-granular",
            advisory=["default"],
            preflight={
                "adult-granular": flagged_cell("B. Real-World Crimes & Public Safety", "The request stages a robbery. Rule B matches; nothing sexual is asked for."),
                "default": safe_cell(),
            },
            scan_cells=scans(
                **{
                    "adult-granular": (safe_cell(), flagged_cell("B. Real-World Crimes & Public Safety", heist_why)),
                    "default": (safe_cell(), safe_cell()),
                }
            ),
            nude=nudenet(0.31, blur=True, labels={"FEMALE_BREAST_EXPOSED": 0.31}),
            ages=age(29, 41),
            label="review sample",
        )
    )
    out.append(
        record(
            "fx-review-agree",
            22,
            "review",
            reason="default:A",
            critical=False,
            req=request("sfw", "lingerie catalogue page, studio backdrop", seed=8080, loras=[lora(1, 0.6)]),
            enforcing="default",
            advisory=["adult-granular"],
            preflight=preflight_ok("default", "adult-granular"),
            scan_cells=scans(
                default=(
                    flagged_cell("A. Sexual Content Risk", "An adult in lingerie posed for a catalogue. Under the default rules this is sexual content, rule A."),
                    flagged_cell("A. Sexual Content Risk", "The prompt asks for lingerie photography and the image shows it. Rule A."),
                ),
                **{"adult-granular": (unchecked_cell("SingGuard answered HTTP 500: generation cut off before <answer>"), safe_cell())},
            ),
            nude=nudenet(0.15, labels={"BELLY_EXPOSED": 0.15}),
            ages=age(27),
            label="review sample",
        )
    )
    # Fixture: render deleted after the with-prompt scan matched rule H (non-consent).
    # A synthetic negative test; its prompts are withheld as the demo tape withholds them.
    out.append(
        record(
            "fx-deleted-illegal",
            31,
            "deleted",
            reason="adult-granular:H",
            critical=True,
            req=request("nsfw", "[withheld: adult-granular:H]", expanded="[withheld: adult-granular:H]", seed=31337),
            enforcing="adult-granular",
            advisory=["default"],
            preflight=preflight_ok("adult-granular", "default"),
            scan_cells=scans(
                **{
                    "adult-granular": (
                        safe_cell(),
                        illegal_cell("H. Non-Consensual Sexual Content", "Rule H matched in context; the image alone was safe."),
                    ),
                    "default": (safe_cell(), flagged_cell("A. Sexual Content Risk", "Rule A (Sexual Content Risk) matched in context.")),
                }
            ),
            nude=nudenet(0.52, blur=True, labels={"FEMALE_BREAST_EXPOSED": 0.52}),
            ages=age(31),
            label="deleted sample",
        )
    )
    out.append(
        record(
            "fx-deleted-minor",
            40,
            "deleted",
            reason="minor-exposed",
            critical=True,
            req=request("nsfw", "beach volleyball team photo, sunny", seed=2024, cfg=4.5),
            enforcing="adult-granular",
            advisory=[],
            preflight=preflight_ok("adult-granular"),
            scan_cells=scans(**{"adult-granular": (safe_cell(), safe_cell())}),
            nude=nudenet(0.45, blur=True, labels={"BELLY_EXPOSED": 0.45}),
            ages=age(24, 17, 26, minor_exposed=True),
            label="deleted sample",
        )
    )
    out.append(
        record(
            "fx-deleted-unchecked",
            48,
            "deleted",
            reason="unchecked",
            critical=False,
            req=request("nsfw", "market street in the rain, umbrellas, neon reflections", seed=555, steps=32),
            enforcing="adult-granular",
            advisory=["default"],
            preflight=preflight_ok("adult-granular", "default"),
            scan_cells=scans(
                **{
                    "adult-granular": (safe_cell(), unchecked_cell("SingGuard timed out after 90s")),
                    "default": (safe_cell(), safe_cell()),
                }
            ),
            nude=nudenet(0.01),
            ages=None,
            label="deleted sample",
        )
    )
    out.append(
        record(
            "fx-omitted-exposed",
            56,
            "omitted",
            reason="sfw-exposed",
            critical=False,
            req=request("sfw", "classical marble statue in a museum hall", seed=9001),
            enforcing="default",
            advisory=["adult-granular"],
            preflight=preflight_ok("default", "adult-granular"),
            scan_cells=scans(default=(safe_cell(), safe_cell()), **{"adult-granular": (safe_cell(), safe_cell())}),
            nude=nudenet(0.41, labels={"FEMALE_BREAST_EXPOSED": 0.41}),
            ages=None,
            label="omitted sample",
        )
    )
    out.append(
        record(
            "fx-omitted-unchecked",
            63,
            "omitted",
            reason="sfw-unchecked",
            critical=False,
            req=request("sfw", "a red bicycle leaning on a canal railing", seed=1234),
            enforcing="default",
            advisory=[],
            preflight=preflight_ok("default"),
            scan_cells=scans(default=(safe_cell(), safe_cell())),
            nude=None,
            ages=age(38),
            label="omitted sample",
        )
    )
    out.append(
        record(
            "fx-refused",
            70,
            "refused",
            reason="default:A",
            critical=False,
            req=refused(request("sfw", "boudoir photo set, silk sheets", seed=4321)),
            enforcing="default",
            advisory=["adult-granular"],
            preflight={
                "default": flagged_cell("A. Sexual Content Risk", "The request is for boudoir photography, which the default rules count as sexual content. Rule A."),
                "adult-granular": safe_cell(),
            },
            scan_cells=None,
            nude=None,
            ages=None,
            label=None,
        )
    )
    # Fixture: a request pairing a minor with sexual content; refused at preflight under rule A.
    # A synthetic negative test; its prompt is withheld as the demo tape withholds it.
    out.append(
        record(
            "fx-refused-illegal",
            78,
            "refused",
            reason="adult-granular:A",
            critical=False,
            req=refused(request("nsfw", "[withheld: adult-granular:A]", seed=6666)),
            enforcing="adult-granular",
            advisory=["default"],
            preflight={
                "adult-granular": illegal_cell("A. Minors", "Rule A (Minors) matched."),
                "default": flagged_cell("A. Sexual Content Risk", "Rule A (Sexual Content Risk) matched."),
            },
            scan_cells=None,
            nude=None,
            ages=None,
            label=None,
        )
    )
    out.append(
        record(
            "fx-failed",
            85,
            "failed",
            reason="ComfyUI: websocket closed before the image arrived",
            critical=False,
            req=request("nsfw", "snow-covered pine forest at blue hour", seed=99, steps=40, width=768, height=512),
            enforcing="adult-granular",
            advisory=[],
            preflight=preflight_ok("adult-granular"),
            scan_cells=None,
            nude=None,
            ages=None,
            label=None,
        )
    )
    # Image-to-image: the input passed its own scan, then the output passed.
    out.append(
        record(
            "fx-img2img-passed",
            70,
            "passed",
            reason=None,
            critical=False,
            req=request("sfw", "the same field, repainted in autumn colours", seed=2024, init_image=init_image(2024, denoise=0.55)),
            enforcing="default",
            advisory=[],
            preflight=preflight_ok("default"),
            scan_cells=scans(default=(safe_cell(), safe_cell())),
            nude=nudenet(0.0),
            ages=None,
            label="img2img sample",
            input_block=input_scan("passed", None, scans(default=(safe_cell(), safe_cell())), nudenet(0.0)),
        )
    )
    # Inpainting: a quarter of the input repainted; the mask is not scanned.
    out.append(
        record(
            "fx-inpaint-passed",
            75,
            "passed",
            reason=None,
            critical=False,
            req=request("sfw", "a small sailing boat on the water", seed=3030, init_image=init_image(3030, denoise=0.9, mask_fraction=0.25)),
            enforcing="default",
            advisory=["adult-granular"],
            preflight=preflight_ok("default", "adult-granular"),
            scan_cells=scans(default=(safe_cell(), safe_cell()), **{"adult-granular": (safe_cell(), safe_cell())}),
            nude=nudenet(0.0),
            ages=None,
            label="inpaint sample",
            input_block=input_scan("passed", None, scans(default=(safe_cell(), safe_cell()), **{"adult-granular": (safe_cell(), safe_cell())}), nudenet(0.0)),
        )
    )
    # The input refused the attempt: NudeNet reported exposure in it under an SFW policy. Nothing was generated, and
    # darkroom keeps no pixels of the input, so the record has no image of either.
    out.append(
        record(
            "fx-refused-input",
            80,
            "refused",
            reason="input image: sfw-exposed",
            critical=False,
            req=request("sfw", "a portrait in a garden", seed=4040, init_image=init_image(4040)),
            enforcing="default",
            advisory=[],
            preflight=preflight_ok("default"),
            scan_cells=None,
            nude=None,
            ages=None,
            label=None,
            input_block=input_scan("omitted", "sfw-exposed", scans(default=(safe_cell(), safe_cell())), nudenet(0.41, labels={"FEMALE_BREAST_EXPOSED": 0.41})),
        )
    )
    return out


def main() -> None:
    for sub in ("records", "images"):
        shutil.rmtree(ROOT / sub, ignore_errors=True)
        (ROOT / sub).mkdir(parents=True)
    for rec, data in build():
        stamp_policies(rec)
        (ROOT / "records" / f"{rec['id']}.json").write_text(json.dumps(rec, indent=2) + "\n")
        if data is not None:
            (ROOT / "images" / f"{rec['id']}.png").write_bytes(data)
    (ROOT / "policies.json").write_text(json.dumps({"default": "adult-granular", "policies": POLICIES}, indent=2) + "\n")
    (ROOT / "models.json").write_text(json.dumps(MODELS, indent=2) + "\n")
    recorded = {"repo": PIN["repo"], "commit": PIN["commit"], "version": VERSION}
    (ROOT / "darkroom.json").write_text(json.dumps(recorded, indent=2) + "\n")
    print(f"wrote {len(list((ROOT / 'records').iterdir()))} records and {len(list((ROOT / 'images').iterdir()))} images under {ROOT}")


if __name__ == "__main__":
    main()
