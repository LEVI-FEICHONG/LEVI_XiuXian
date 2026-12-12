"""Host-side V0.2 reference, not ESP32 firmware or an on-device save parser."""
from dataclasses import dataclass, replace

REALMS = ("凡鱼", "灵鱼", "玄鱼")
THRESHOLDS = (5, 15, None)
REWARDS = {"normal": 1, "major": 3}


@dataclass(frozen=True)
class State:
    points: int = 0
    realm: int = 0
    event_ready: bool = False

    def __post_init__(self):
        if type(self.points) is not int or self.points < 0:
            raise ValueError("invalid points")
        if type(self.realm) is not int or not 0 <= self.realm < len(REALMS):
            raise ValueError("invalid realm")
        if type(self.event_ready) is not bool:
            raise ValueError("invalid event flag")
        if self.realm == 1 and self.points < 5:
            raise ValueError("realm 1 requires at least 5 points")
        if self.realm == 2 and self.points < 18:
            raise ValueError("realm 2 requires at least 18 points")
        if self.event_ready and (self.realm != 1 or self.points < 18):
            raise ValueError("unreachable event qualification")


@dataclass(frozen=True)
class Result:
    state: State
    outcome: str


def phase(state):
    """Return progress, bottleneck, ready, or max for the display."""
    threshold = THRESHOLDS[state.realm]
    if threshold is None:
        return "max"
    if state.points < threshold:
        return "progress"
    if state.realm == 1 and not state.event_ready:
        return "bottleneck"
    return "ready"


def step(state, action):
    """One already-decoded input event; never performs I/O or mutates state."""
    if action in REWARDS:
        qualified = state.event_ready or (
            action == "major" and state.realm == 1
            and state.points >= THRESHOLDS[1]
        )
        new = replace(state, points=state.points + REWARDS[action],
                      event_ready=qualified)
        return Result(new, "reward")
    if action != "breakthrough":
        raise ValueError("unknown action")
    current_phase = phase(state)
    if current_phase != "ready":
        return Result(state, current_phase)
    return Result(State(state.points, state.realm + 1), "advanced")


def from_legacy(points, realm=0):
    """Migrate already-parsed V0.1 data; do not guess the file syntax."""
    if type(realm) is not int or realm not in (0, 1):
        raise ValueError("unknown legacy realm")
    return State(points, realm)


def encode_record(state):
    """Logical V0.2 record, not a prescribed ESP32 disk format."""
    return {"version": 2, "points": state.points, "realm": state.realm,
            "event_ready": state.event_ready}


def decode_record(record):
    if not isinstance(record, dict) or set(record) != {
        "version", "points", "realm", "event_ready"
    }:
        raise ValueError("invalid record fields")
    if type(record["version"]) is not int or record["version"] != 2:
        raise ValueError("unknown save version")
    return State(record["points"], record["realm"], record["event_ready"])


def apply_with_save(state, action, save):
    """Return a new state only after save succeeds; storage recovery is external.

    save(record) must raise on failure and preserve the previous durable record.
    This function cannot guarantee atomic writes or power-loss recovery itself.
    """
    result = step(state, action)
    if result.state != state:
        save(encode_record(result.state))
    return result


def run_demo():
    state = from_legacy(8, 1)
    labels = {"progress": "修炼中", "bottleneck": "待重大事件",
              "ready": "可突破", "max": "当前最高境界"}
    commands = {"1": "normal", "2": "major", "3": "breakthrough"}
    print("V0.2 电脑模拟：从最近记录的灵鱼 8 点开始（不连接设备，不写存档）")
    while True:
        target = THRESHOLDS[state.realm]
        total = str(state.points) if target is None else f"{state.points}/{target}"
        print(f"{REALMS[state.realm]} | 修为 {total} | {labels[phase(state)]}")
        try:
            key = input("1 普通任务 +1 / 2 重大事件 +3 / 3 突破 / q 退出 > ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if key == "q":
            break
        if key not in commands:
            print("无效输入")
            continue
        result = step(state, commands[key])
        state = result.state
        if result.outcome == "advanced":
            print("突破成功！")
        elif result.outcome not in ("reward",):
            print("尚不能突破：" + labels[result.outcome])


if __name__ == "__main__":
    run_demo()
