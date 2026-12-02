from pathlib import Path

from backend.vision.eval_utils import (
    compute_count_proxies,
    format_debug_table,
    format_eval_table,
    parse_labels_yaml,
)


def test_compute_count_proxies_and_zero_cases() -> None:
    empty = compute_count_proxies([], [])
    assert empty["n"] == 0
    assert empty["recall_proxy"] is None
    assert empty["precision_proxy"] is None
    assert empty["mae"] is None

    zero_all = compute_count_proxies([0, 0], [0, 0])
    assert zero_all["recall_proxy"] is None
    assert zero_all["precision_proxy"] is None
    assert zero_all["mae"] == 0.0

    mixed = compute_count_proxies([2, 4, 0], [3, 2, 1])
    assert mixed["sum_pred"] == 6
    assert mixed["sum_true"] == 6
    assert mixed["sum_min"] == 4
    assert mixed["recall_proxy"] == round(4 / 6, 4)
    assert mixed["precision_proxy"] == round(4 / 6, 4)
    assert mixed["mae"] == round((1 + 2 + 1) / 3, 4)


def test_parse_labels_yaml_ignores_unverified(tmp_path: Path) -> None:
    labels_file = tmp_path / "labels.yaml"
    labels_file.write_text(
        """
images:
  a.jpg:
    verified: true
    persons: 3
    helmets_worn: 2
    helmets_missing: 1
    vests_worn: 2
    vests_missing: 1
  b.jpg:
    verified: false
    persons: 5
    helmets_worn: 5
    helmets_missing: 0
    vests_worn: 5
    vests_missing: 0
""",
        encoding="utf-8",
    )
    verified, unverified = parse_labels_yaml(labels_file)
    assert list(verified.keys()) == ["a.jpg"]
    assert verified["a.jpg"]["persons"] == 3
    assert unverified == ["b.jpg"]


def test_table_formatters() -> None:
    dbg = format_debug_table(
        [
            {
                "class_name": "person",
                "count": 2,
                "max_conf": 0.91,
                "top": [{"conf": 0.91, "bbox": [0.1, 0.2, 0.3, 0.8]}],
            }
        ]
    )
    assert "person" in dbg
    assert "0.9100" in dbg

    ev = format_eval_table(
        [
            {
                "model": "test/model:best.pt",
                "imgsz": 640,
                "conf": 0.25,
                "metric": "persons",
                "recall_proxy": 0.85,
                "precision_proxy": 1.0,
                "mae": 0.33,
            }
        ]
    )
    assert "test/model:best.pt" in ev
    assert "0.850" in ev
