/**
 * Silenced Voices — ROS (roslibjs) Bridge & Robot Cue Dispatcher
 * Gracefully handles offline/simulation testing when rosbridge_websocket is not running.
 */
(function (global) {
  class RosRobotBridge {
    constructor(config) {
      this.cfg = config.ros;
      this.storageKey = config.storageKeys.rosUrl;
      this.url = this.resolveInitialUrl();

      this.ros = null;
      this.status = "disconnected"; // 'disconnected' | 'connecting' | 'connected' | 'error'
      this.lastError = null;
      this.cueTopic = null;
      this.trackingTopic = null;
      this.robotTopics = new Map();
      this.commandLog = [];
      this.lastTrackingSentMs = 0;
      this.onStatusChange = () => {};
    }

    resolveInitialUrl() {
      try {
        const params = new URLSearchParams(window.location.search);
        if (params.get("ros")) return params.get("ros");
        const saved = localStorage.getItem(this.storageKey);
        if (saved) return saved;
      } catch (_) {}
      return this.cfg.defaultUrl;
    }

    connect(customUrl) {
      if (customUrl) {
        this.url = customUrl.trim();
        try {
          localStorage.setItem(this.storageKey, this.url);
        } catch (_) {}
      }

      if (this.ros) {
        try {
          this.ros.close();
        } catch (_) {}
        this.ros = null;
      }

      if (typeof ROSLIB === "undefined") {
        this.status = "error";
        this.lastError = "ROSLIB not loaded (simulation log mode active)";
        this.onStatusChange(this.getState());
        return;
      }

      this.status = "connecting";
      this.lastError = null;
      this.onStatusChange(this.getState());

      try {
        this.ros = new ROSLIB.Ros({ url: this.url });

        this.ros.on("connection", () => {
          this.status = "connected";
          this.lastError = null;
          this.initTopics();
          this.pushLog("SYS", `Connected to rosbridge (${this.url})`);
          this.onStatusChange(this.getState());
        });

        this.ros.on("error", () => {
          this.status = "error";
          this.lastError = `Cannot reach ${this.url} (simulating locally)`;
          this.onStatusChange(this.getState());
        });

        this.ros.on("close", () => {
          if (this.status === "connected") {
            this.pushLog("SYS", "Disconnected from rosbridge");
          }
          this.status = "disconnected";
          this.onStatusChange(this.getState());
        });
      } catch (err) {
        this.status = "error";
        this.lastError = err?.message || "ROS init error";
        this.onStatusChange(this.getState());
      }
    }

    initTopics() {
      if (!this.ros) return;

      this.cueTopic = new ROSLIB.Topic({
        ros: this.ros,
        name: this.cfg.cueTopic,
        messageType: "std_msgs/String"
      });

      this.trackingTopic = new ROSLIB.Topic({
        ros: this.ros,
        name: this.cfg.trackingTopic,
        messageType: "std_msgs/String"
      });

      this.robotTopics.clear();
      for (const robot of this.cfg.robots) {
        this.robotTopics.set(
          robot.id,
          new ROSLIB.Topic({
            ros: this.ros,
            name: `${this.cfg.robotCommandPrefix}/${robot.id}/cmd`,
            messageType: "std_msgs/String"
          })
        );
      }
    }

    pushLog(tag, summary, payload) {
      const entry = {
        time: new Date().toLocaleTimeString("en-GB", { hour12: false }),
        tag,
        summary,
        payload: payload || null,
        liveSent: this.status === "connected"
      };
      this.commandLog.unshift(entry);
      if (this.commandLog.length > 24) this.commandLog.pop();
    }

    publishString(topic, payloadObj) {
      if (this.status !== "connected" || !topic) return false;
      try {
        const msg = new ROSLIB.Message({ data: JSON.stringify(payloadObj) });
        topic.publish(msg);
        return true;
      } catch (_) {
        return false;
      }
    }

    triggerSceneCue(sceneId, sceneMeta) {
      if (!sceneMeta) return;
      const timestamp = Date.now();
      const masterPayload = {
        event: "SCENE_CUE",
        sceneId,
        sceneCode: sceneMeta.code,
        formation: sceneMeta.robotCue?.formation || "idle",
        robots: sceneMeta.robotCue || {},
        timestamp
      };

      this.publishString(this.cueTopic, masterPayload);

      // Also dispatch per-robot command topics for Kebbi x2, AiNex x1, Mini Dog x2
      for (const robot of this.cfg.robots) {
        const cmd = sceneMeta.robotCue?.[robot.id];
        if (!cmd) continue;
        const robotTopic = this.robotTopics.get(robot.id);
        this.publishString(robotTopic, {
          robotId: robot.id,
          sceneId,
          sceneCode: sceneMeta.code,
          ...cmd,
          timestamp
        });
      }

      this.pushLog(
        `CUE_${sceneId}`,
        `${sceneMeta.code} -> 5 robots (${sceneMeta.robotCue?.formation})`,
        masterPayload
      );
    }

    triggerRobotAction(robotId, actionName, extra) {
      const payload = {
        event: "MANUAL_ROBOT_CMD",
        robotId,
        action: actionName,
        ...(extra || {}),
        timestamp: Date.now()
      };
      const robotTopic = this.robotTopics.get(robotId);
      this.publishString(robotTopic, payload);
      this.pushLog("ROBOT", `${robotId}: ${actionName}`, payload);
    }

    triggerBlackout(isBlackout) {
      const payload = {
        event: isBlackout ? "BLACKOUT_ON" : "BLACKOUT_OFF",
        formation: isBlackout ? "standby_freeze" : "resume",
        timestamp: Date.now()
      };
      this.publishString(this.cueTopic, payload);
      this.pushLog("CUE_B", isBlackout ? "BLACKOUT -> robots standby" : "BLACKOUT cleared", payload);
    }

    publishTrackingSnapshot(actors, stageW, stageH) {
      if (this.status !== "connected" || !this.trackingTopic) return;
      const now = performance.now();
      if (now - this.lastTrackingSentMs < 100) return; // 10 Hz cap
      this.lastTrackingSentMs = now;

      const normalized = actors.map((a) => ({
        id: a.id,
        nx: Number((a.x / stageW).toFixed(3)),
        ny: Number((a.y / stageH).toFixed(3)),
        source: a.source
      }));

      this.publishString(this.trackingTopic, {
        count: normalized.length,
        actors: normalized,
        timestamp: Date.now()
      });
    }

    getState() {
      return {
        url: this.url,
        status: this.status,
        lastError: this.lastError,
        recentLogs: this.commandLog.slice(0, 8)
      };
    }
  }

  global.RosRobotBridge = RosRobotBridge;
})(window);
