def test_post_heartbeat_sends_bearer(respx_mock):
    import respx
    from httpx import Response
    from lookout_agent.heartbeat import post_heartbeat

    route = respx.post("https://api.example/api/agent/heartbeat").mock(
        return_value=Response(204)
    )
    status = post_heartbeat("https://api.example", "lookout_sit_abc")
    assert status == 204
    assert route.called
    request = route.calls.last.request
    assert request.headers["Authorization"] == "Bearer lookout_sit_abc"
    assert str(request.url) == "https://api.example/api/agent/heartbeat"
