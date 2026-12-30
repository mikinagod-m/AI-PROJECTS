def test_poll_and_post_event(respx_mock):
    import respx
    from httpx import Response
    from lookout_agent.events import poll_frigate_events, post_event

    respx.get("http://127.0.0.1:5000/api/events").mock(
        return_value=Response(
            200,
            json=[
                {
                    "id": "frigate-1",
                    "camera": "reception",
                    "label": "person",
                    "start_time": 1.0,
                    "end_time": 2.0,
                }
            ],
        )
    )
    events = poll_frigate_events("http://127.0.0.1:5000")
    assert events == [
        {
            "frigateName": "reception",
            "label": "person",
            "startAt": 1.0,
            "endAt": 2.0,
            "frigateEventId": "frigate-1",
        }
    ]

    route = respx.post("https://api.example/api/agent/events").mock(
        return_value=Response(200, json={"eventId": "evt-1"})
    )
    result = post_event("https://api.example", "lookout_sit_abc", events[0])
    assert result == {"eventId": "evt-1"}
    assert route.called
    request = route.calls.last.request
    assert request.headers["Authorization"] == "Bearer lookout_sit_abc"


def test_poll_maps_frigate_labels(respx_mock):
    import respx
    from httpx import Response
    from lookout_agent.events import poll_frigate_events

    respx.get("http://127.0.0.1:5000/api/events").mock(
        return_value=Response(
            200,
            json=[
                {
                    "id": "a",
                    "camera": "reception",
                    "label": "car",
                    "start_time": 10.0,
                    "end_time": 11.0,
                },
                {
                    "id": "b",
                    "camera": "reception",
                    "label": "dog",
                    "start_time": 12.0,
                    "end_time": 13.0,
                },
                {
                    "id": "c",
                    "camera": "reception",
                    "label": "cat",
                    "start_time": 14.0,
                    "end_time": 15.0,
                },
                {
                    "id": "d",
                    "camera": "reception",
                    "label": "bird",
                    "start_time": 16.0,
                    "end_time": 17.0,
                },
            ],
        )
    )
    events = poll_frigate_events("http://127.0.0.1:5000")
    assert [e["label"] for e in events] == ["vehicle", "animal", "animal"]
    assert [e["frigateEventId"] for e in events] == ["a", "b", "c"]


def test_poll_skips_in_progress_events(respx_mock):
    import respx
    from httpx import Response
    from lookout_agent.events import poll_frigate_events

    respx.get("http://127.0.0.1:5000/api/events").mock(
        return_value=Response(
            200,
            json=[
                {
                    "id": "open",
                    "camera": "reception",
                    "label": "person",
                    "start_time": 1.0,
                    "end_time": None,
                },
                {
                    "id": "done",
                    "camera": "reception",
                    "label": "person",
                    "start_time": 2.0,
                    "end_time": 3.0,
                },
            ],
        )
    )
    events = poll_frigate_events("http://127.0.0.1:5000")
    assert [e["frigateEventId"] for e in events] == ["done"]


def test_push_event_uploads_clip(respx_mock):
    import respx
    from httpx import Response
    from lookout_agent.events import push_event_with_clip

    respx.post("https://api.example/api/agent/events").mock(
        return_value=Response(200, json={"eventId": "evt-1"})
    )
    respx.get("http://frigate:5000/api/events/frigate-1/clip.mp4").mock(
        return_value=Response(200, content=b"mp4")
    )
    clip_route = respx.post("https://api.example/api/agent/clips").mock(
        return_value=Response(200, json={"clipId": "c1"})
    )
    uploaded: set[str] = set()
    push_event_with_clip(
        "https://api.example",
        "lookout_sit_abc",
        "http://frigate:5000",
        {
            "frigateName": "reception",
            "label": "person",
            "startAt": 1.0,
            "endAt": 2.0,
            "frigateEventId": "frigate-1",
        },
        uploaded,
        probe=lambda _path: 5.0,
    )
    assert clip_route.called
    assert "frigate-1" in uploaded


def test_push_event_skips_in_progress(respx_mock):
    import respx
    from httpx import Response
    from lookout_agent.events import push_event_with_clip

    events_route = respx.post("https://api.example/api/agent/events").mock(
        return_value=Response(200, json={"eventId": "evt-1"})
    )
    uploaded: set[str] = set()
    push_event_with_clip(
        "https://api.example",
        "lookout_sit_abc",
        "http://frigate:5000",
        {
            "frigateName": "reception",
            "label": "person",
            "startAt": 1.0,
            "endAt": None,
            "frigateEventId": "open-1",
        },
        uploaded,
        probe=lambda _path: 5.0,
    )
    assert not events_route.called
    assert uploaded == set()
