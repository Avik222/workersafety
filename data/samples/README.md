# Vision Sample Set

Place 3–10 real daylight construction photos (plus 1–2 hard examples: glare, occlusion, distance) in this folder (`*.jpg`, `*.jpeg`, `*.png`, `*.webp`). Images in `data/samples/` are git-ignored.

After adding images, update `data/samples/labels.yaml` with the ground-truth counts for each image and set `verified: true` once you have checked them by hand. `python -m scripts.vision_eval` evaluates **only** `verified: true` entries.
