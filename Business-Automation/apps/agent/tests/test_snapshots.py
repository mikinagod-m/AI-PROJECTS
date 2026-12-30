def test_fetch_and_put_snapshot(respx_mock):
    import respx
    from httpx import Response
    from lookout_agent.snapshots import fetch_frigate_snapshot, put_snapshot

    jpeg = b"\xff\xd8\xff\x00"
    respx.get("http://frigate:5000/api/reception/latest.jpg").mock(
        return_value=Response(200, content=jpeg)
    )
    assert fetch_frigate_snapshot("http://frigate:5000", "reception") == jpeg

    route = respx.put("https://api.example/api/agent/snapshots/reception").mock(
        return_value=Response(204)
    )
    status = put_snapshot("https://api.example", "lookout_sit_abc", "reception", jpeg)
    assert status == 204
    assert route.called
    request = route.calls.last.request
    assert request.headers["Authorization"] == "Bearer lookout_sit_abc"
    assert request.content == jpeg


def test_assert_snapshot_rejects_over_500kb():
    from lookout_agent.snapshots import assert_snapshot_allowed

    assert assert_snapshot_allowed(500 * 1024) == {"ok": True}
    assert assert_snapshot_allowed(500 * 1024 + 1) == {
        "ok": False,
        "error": "too_large",
    }
