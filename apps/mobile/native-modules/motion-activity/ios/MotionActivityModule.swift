import CoreMotion
import ExpoModulesCore

public class MotionActivityModule: Module {
  private let manager = CMMotionActivityManager()

  public func definition() -> ModuleDefinition {
    Name("MotionActivity")
    Events("onActivity")

    Function("isAvailable") { CMMotionActivityManager.isActivityAvailable() }

    AsyncFunction("start") { (promise: Promise) in
      guard CMMotionActivityManager.isActivityAvailable() else { promise.resolve(false); return }
      self.manager.startActivityUpdates(to: OperationQueue.main) { [weak self] activity in
        guard let a = activity, let self = self else { return }
        let state: String
        if a.automotive { state = "driving" }
        else if a.cycling { state = "cycling" }
        else if a.running { state = "running" }
        else if a.walking { state = "walking" }
        else if a.stationary { state = "stationary" }
        else { state = "unknown" }
        let conf: String = a.confidence == .high ? "high" : (a.confidence == .medium ? "medium" : "low")
        self.sendEvent("onActivity", ["activity": state, "confidence": conf])
      }
      promise.resolve(true)
    }

    Function("stop") { self.manager.stopActivityUpdates() }
  }
}
