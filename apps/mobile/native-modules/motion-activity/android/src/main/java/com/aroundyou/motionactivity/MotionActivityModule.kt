package com.aroundyou.motionactivity

import android.Manifest
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.location.ActivityRecognition
import com.google.android.gms.location.ActivityTransition
import com.google.android.gms.location.ActivityTransitionRequest
import com.google.android.gms.location.DetectedActivity
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MotionActivityModule : Module() {
  private val context: Context get() = requireNotNull(appContext.reactContext)
  private var pending: PendingIntent? = null

  override fun definition() = ModuleDefinition {
    Name("MotionActivity")
    Events("onActivity")

    OnCreate { instance = this@MotionActivityModule }
    OnDestroy { if (instance === this@MotionActivityModule) instance = null }

    Function("isAvailable") {
      GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS
    }

    AsyncFunction("start") { promise: Promise ->
      val granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
        ContextCompat.checkSelfPermission(context, Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED
      if (!granted) { promise.resolve(false); return@AsyncFunction }
      val types = listOf(
        DetectedActivity.IN_VEHICLE, DetectedActivity.ON_BICYCLE, DetectedActivity.RUNNING,
        DetectedActivity.WALKING, DetectedActivity.STILL
      )
      val transitions = types.map {
        ActivityTransition.Builder().setActivityType(it).setActivityTransition(ActivityTransition.ACTIVITY_TRANSITION_ENTER).build()
      }
      val intent = Intent(context, ActivityTransitionReceiver::class.java)
      val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
      pending = PendingIntent.getBroadcast(context, 4207, intent, flags)
      ActivityRecognition.getClient(context)
        .requestActivityTransitionUpdates(ActivityTransitionRequest(transitions), pending!!)
        .addOnSuccessListener { promise.resolve(true) }
        .addOnFailureListener { promise.resolve(false) }
    }

    Function("stop") {
      pending?.let { ActivityRecognition.getClient(context).removeActivityTransitionUpdates(it) }
      pending = null
    }
  }

  fun emit(activityType: Int) {
    val state = when (activityType) {
      DetectedActivity.IN_VEHICLE -> "driving"
      DetectedActivity.ON_BICYCLE -> "cycling"
      DetectedActivity.RUNNING -> "running"
      DetectedActivity.WALKING, DetectedActivity.ON_FOOT -> "walking"
      DetectedActivity.STILL -> "stationary"
      else -> "unknown"
    }
    // Transition API only reports confident transitions.
    sendEvent("onActivity", mapOf("activity" to state, "confidence" to "high"))
  }

  companion object { @Volatile var instance: MotionActivityModule? = null }
}
