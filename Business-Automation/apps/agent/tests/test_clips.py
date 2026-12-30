def test_assert_clip_allowed_rejects_over_20s():
    from lookout_agent.clips import assert_clip_allowed

    assert assert_clip_allowed(21) == {"ok": False, "error": "too_long"}
    assert assert_clip_allowed(20) == {"ok": True}


def test_probe_duration_uses_stubbed_probe():
    from lookout_agent.clips import probe_duration_s

    assert probe_duration_s("clip.mp4", probe=lambda _path: 12.5) == 12.5


def test_probe_duration_returns_none_when_probe_fails():
    from lookout_agent.clips import probe_duration_s

    def boom(_path):
        raise RuntimeError("ffprobe missing")

    assert probe_duration_s("clip.mp4", probe=boom) is None


def test_post_clip_skips_upload_when_probe_says_too_long(respx_mock):
    import respx
    from httpx import Response
    from lookout_agent.clips import post_clip

    route = respx.post("https://api.example/api/agent/clips").mock(
        return_value=Response(200, json={"clipId": "c1"})
    )
    result = post_clip(
        "https://api.example",
        "lookout_sit_abc",
        event_id="evt-1",
        clip_bytes=b"fake",
        probe=lambda _path: 21,
    )
    assert result == {"ok": False, "error": "too_long"}
    assert not route.called


def test_post_clip_rejects_when_probe_fails(respx_mock):
    import respx
    from httpx import Response
    from lookout_agent.clips import post_clip

    route = respx.post("https://api.example/api/agent/clips").mock(
        return_value=Response(200, json={"clipId": "c1"})
    )

    def boom(_path):
        raise RuntimeError("ffprobe missing")

    result = post_clip(
        "https://api.example",
        "lookout_sit_abc",
        event_id="evt-1",
        clip_bytes=b"fake",
        probe=boom,
    )
    assert result == {"ok": False, "error": "probe_failed"}
    assert not route.called
