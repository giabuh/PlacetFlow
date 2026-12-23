# SPDX-License-Identifier: Apache-2.0
"""Disposable engine-only probe. Requires Python 3, requests and Docker."""

import io
import zipfile
import secrets
import subprocess
import time

import requests

password = secrets.token_hex(20)
container = subprocess.check_output(
    [
        "docker",
        "run",
        "-d",
        "--rm",
        "-p",
        "127.0.0.1::8080",
        "-e",
        "FLOWABLE_REST_APP_ADMIN_USER_ID=probe",
        "-e",
        "FLOWABLE_REST_APP_ADMIN_PASSWORD=" + password,
        "-e",
        "FLOWABLE_REST_APP_CREATE_DEMO_DEFINITIONS=false",
        "-e",
        "SPRING_DATASOURCE_URL=jdbc:h2:mem:flowcheck;DB_CLOSE_DELAY=-1",
        "-e",
        "SPRING_DATASOURCE_DRIVER_CLASS_NAME=org.h2.Driver",
        "flowable/flowable-rest:7.1.0",
    ],
    text=True,
).strip()
try:
    addr = subprocess.check_output(
        ["docker", "port", container, "8080"], text=True
    ).strip()
    base = "http://" + addr + "/flowable-rest/service/"
    s = requests.Session()
    s.trust_env = False
    s.auth = ("probe", password)
    for _ in range(90):
        try:
            if s.get(base + "repository/process-definitions", timeout=2).ok:
                break
        except requests.RequestException:
            pass
        time.sleep(1)
    else:
        raise RuntimeError("Temporary engine did not start")

    def req(method, path, **kw):
        r = s.request(method, base + path, timeout=8, **kw)
        if not r.ok:
            print(r.status_code, r.text[:600])
            r.raise_for_status()
        return r.json() if r.content else None

    def deploy(k, body, edges):
        xml = (
            '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" targetNamespace="probe"><process id="'
            + k
            + '" isExecutable="true">'
            + body
            + '<endEvent id="end"/>'
        )
        for i, (a, b) in enumerate(edges):
            xml += f'<sequenceFlow id="e{i}" sourceRef="{a}" targetRef="{b}"/>'
        xml += "</process></definitions>"
        print(
            k,
            req(
                "POST",
                "repository/deployments",
                files={"file": (k + ".bpmn20.xml", xml, "application/xml")},
            )["id"],
        )

    def tasks():
        return {
            x["taskDefinitionKey"]: x["id"] for x in req("GET", "runtime/tasks")["data"]
        }

    def finish(k):
        req("POST", "runtime/tasks/" + tasks()[k], json={"action": "complete"})

    deploy(
        "child",
        '<startEvent id="start"/><userTask id="inspect"/>',
        [("start", "inspect"), ("inspect", "end")],
    )
    deploy(
        "parent",
        '<startEvent id="start"/><parallelGateway id="fork"/><callActivity id="call" calledElement="child"/><userTask id="review"/><parallelGateway id="join"/>',
        [
            ("start", "fork"),
            ("fork", "call"),
            ("fork", "review"),
            ("call", "join"),
            ("review", "join"),
            ("join", "end"),
        ],
    )
    req("POST", "runtime/process-instances", json={"processDefinitionKey": "parent"})
    print(tasks())
    assert set(tasks()) == {"review", "inspect"}
    finish("review")
    assert (
        set(tasks()) == {"inspect"}
        and req("GET", "runtime/process-instances")["total"] == 2
    )
    finish("inspect")
    assert req("GET", "runtime/process-instances")["total"] == 0
    print("PASS parallel and child join")
    deploy(
        "timer",
        '<startEvent id="start"><timerEventDefinition><timeDuration>PT2S</timeDuration></timerEventDefinition></startEvent><userTask id="scheduled"/>',
        [("start", "scheduled"), ("scheduled", "end")],
    )
    for i in range(90):
        if "scheduled" in tasks():
            break
        time.sleep(1)
    assert "scheduled" in tasks()
    print("PASS timer start")
    finish("scheduled")
    deploy(
        "waiting",
        '<startEvent id="start"/><userTask id="hold"/><callActivity id="call" calledElement="child"/>',
        [("start", "hold"), ("hold", "call"), ("call", "end")],
    )
    req("POST", "runtime/process-instances", json={"processDefinitionKey": "waiting"})
    assert set(tasks()) == {"hold"}
    deploy(
        "child",
        '<startEvent id="start"/><userTask id="inspectV2"/>',
        [("start", "inspectV2"), ("inspectV2", "end")],
    )
    finish("hold")
    assert set(tasks()) == {"inspectV2"}
    print("PASS unpinned call selected child V2")
    finish("inspectV2")

    # Parent and child ship in the same immutable engine deployment. No global latest lookup.
    def release(number):
        bundle = io.BytesIO()
        with zipfile.ZipFile(bundle, "w") as archive:
            for key, body, steps in [
                ("pinnedChild", f'<userTask id="verify{number}"/>', [f"verify{number}"]),
                ("pinnedParent", (
                    '<userTask id="waitHere"/>'
                    '<callActivity id="invoke" calledElement="pinnedChild" flowable:sameDeployment="true" flowable:inheritVariables="false">'
                    '<extensionElements><flowable:in source="code" target="asset"/>'
                    '<flowable:out source="approved" target="result"/></extensionElements></callActivity>'
                    '<userTask id="checkResult"/>'
                ), ["waitHere", "invoke", "checkResult"]),
            ]:
                sequence = ["start", *steps, "end"]
                paths = "".join(f'<sequenceFlow id="flow{i}" sourceRef="{a}" targetRef="{b}"/>'
                                for i, (a, b) in enumerate(zip(sequence, sequence[1:])))
                xml = ('<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" '
                       'xmlns:flowable="http://flowable.org/bpmn" targetNamespace="probe">'
                       f'<process id="{key}" isExecutable="true"><startEvent id="start"/>{body}'
                       f'<endEvent id="end"/>{paths}</process></definitions>')
                archive.writestr(key + ".bpmn20.xml", xml)
        return req("POST", "repository/deployments", files={"file": ("release.zip", bundle.getvalue(), "application/zip")})

    def begin():
        return req("POST", "runtime/process-instances", json={"processDefinitionKey":"pinnedParent",
            "variables":[{"name":"code","value":"TB-01"},{"name":"parentOnly","value":"hidden"}]})["id"]

    def variables(run):
        return {v["name"]:v["value"] for v in req("GET","runtime/process-instances/"+run+"/variables")}

    def verify(parent, number):
        finish("waitHere")
        key = f"verify{number}"
        assert set(tasks()) == {key}, tasks()
        child = req("GET", "runtime/tasks/" + tasks()[key])["processInstanceId"]
        inputs = variables(child)
        assert inputs.get("asset") == "TB-01" and "parentOnly" not in inputs and "code" not in inputs
        req("POST","runtime/tasks/"+tasks()[key],json={"action":"complete","variables":[
            {"name":"approved","value":True},{"name":"childOnly","value":"hidden"}]})
        outputs = variables(parent)
        assert outputs.get("result") is True and outputs.get("parentOnly") == "hidden"
        assert not set(outputs).intersection({"approved","childOnly","asset"})
        finish("checkResult")

    release(1)
    older = begin()
    release(2)
    verify(older, 1)
    verify(begin(), 2)
    print("PASS same-deployment binding preserved child V1 for waiting parent and isolated both variable sets")

    # D51: a suspended definition starts nothing, whichever way it is named, while its open cases run on, their timers included.
    held = ('<startEvent id="start"/><userTask id="look"/><userTask id="late"/>'
            '<boundaryEvent id="limit" attachedToRef="look"><timerEventDefinition><timeDuration>PT8S</timeDuration></timerEventDefinition></boundaryEvent>')
    deploy("stopped", held, [("start", "look"), ("look", "end"), ("limit", "late"), ("late", "end")])
    [definition] = req("GET", "repository/process-definitions?key=stopped&latest=true")["data"]
    path = "repository/process-definitions/" + definition["id"]
    answered, waiting = [req("POST", "runtime/process-instances", json={"processDefinitionId": definition["id"]})["id"] for _ in range(2)]
    req("PUT", path, json={"action": "suspend", "includeProcessInstances": False})
    [now] = req("GET", "repository/process-definitions?latest=true&key=stopped")["data"]
    assert now["suspended"] is True
    for body in ({"processDefinitionId": definition["id"]}, {"processDefinitionKey": "stopped"}):
        refused = s.post(base + "runtime/process-instances", json=body, timeout=8)
        assert not refused.ok and "is suspended" in refused.text, (refused.status_code, refused.text[:300])
        print("refused", refused.status_code, refused.text[:160])
    open_tasks = {t["processInstanceId"]: t["id"] for t in req("GET", "runtime/tasks?processDefinitionId=" + definition["id"])["data"]}
    req("POST", "runtime/tasks/" + open_tasks[answered], json={"action": "complete"})
    for _ in range(90):
        if "late" in tasks():
            break
        time.sleep(1)
    assert set(tasks()) == {"late"}, tasks()
    finish("late")
    req("PUT", path, json={"action": "activate", "includeProcessInstances": False})
    print("twice", s.put(base + path, json={"action": "activate"}, timeout=8).status_code)
    req("POST", "runtime/process-instances", json={"processDefinitionKey": "stopped"})
    finish("look")
    print("PASS stopped definition starts nothing, its open cases finish, and it opens again")
finally:
    subprocess.run(["docker", "stop", "-t", "3", container], check=True)
