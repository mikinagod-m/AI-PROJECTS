from lookout_agent.loop import (
    CAMERAS_S,
    EVENTS_S,
    HEARTBEAT_S,
    SNAPSHOTS_S,
    due,
)


def test_loop_intervals():
    assert HEARTBEAT_S == 30
    assert EVENTS_S == 5
    assert CAMERAS_S == 60
    assert SNAPSHOTS_S == 5
    assert due(None, 0, HEARTBEAT_S) is True
    assert due(0, 29, HEARTBEAT_S) is False
    assert due(0, 30, HEARTBEAT_S) is True
