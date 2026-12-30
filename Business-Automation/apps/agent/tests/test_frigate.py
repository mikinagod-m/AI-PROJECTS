from lookout_agent.frigate import apply_frigate_config, render_frigate_cameras

SEED = """\
mqtt:
  enabled: false
detectors:
  cpu:
    type: cpu
ffmpeg:
  hwaccel_args: []
record:
  enabled: true
snapshots:
  enabled: true
cameras: {}
"""


def test_render_includes_rtsp():
    yaml = render_frigate_cameras([
        {"frigateName": "reception", "rtspUrl": "rtsp://cam/stream"}
    ])
    assert "reception:" in yaml
    assert 'path: "rtsp://cam/stream"' in yaml


def test_render_quotes_rtsp_with_hash():
    yaml = render_frigate_cameras([
        {
            "frigateName": "gate",
            "rtspUrl": "rtsp://user:p#ass@cam/stream",
        }
    ])
    assert 'path: "rtsp://user:p#ass@cam/stream"' in yaml


def test_apply_keeps_seed_keys(tmp_path, respx_mock):
    import respx
    from httpx import Response

    respx.post("http://127.0.0.1:5000/api/reload").mock(return_value=Response(200))
    path = tmp_path / "config.yml"
    path.write_text(SEED, encoding="utf-8")
    apply_frigate_config(
        str(path),
        [{"frigateName": "reception", "rtspUrl": "rtsp://cam/stream"}],
    )
    merged = path.read_text(encoding="utf-8")
    for key in ("mqtt:", "record:", "snapshots:", "detectors:", "ffmpeg:"):
        assert key in merged
    assert "enabled: false" in merged
    assert "reception:" in merged
    assert 'path: "rtsp://cam/stream"' in merged
    assert merged.strip().startswith("mqtt:")
