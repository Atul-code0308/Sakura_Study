package com.sakurastudy.app

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.ink.authoring.InProgressStrokeId
import androidx.ink.authoring.InProgressStrokesFinishedListener
import androidx.ink.authoring.InProgressStrokesView
import androidx.ink.brush.Brush
import androidx.ink.brush.StockBrushes
import androidx.ink.strokes.Stroke
import androidx.input.motionprediction.MotionEventPredictor
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.max
import kotlin.math.min

/**
 * Level 2 Native Android Stylus Plugin for Sakura Study.
 *
 * Uses Jetpack Ink (`androidx.ink:1.0.0`) with hardware-accelerated front-buffered
 * rendering (`InProgressStrokesView`), Android MotionEventPredictor (`androidx.input`),
 * unbuffered touch dispatch, and true OS-level palm rejection (`TOOL_TYPE_STYLUS`).
 *
 * Fingers pass straight through when Stylus-Only is active so 1-finger scroll and
 * 2-finger pinch-zoom remain completely native inside the WebView.
 */
@CapacitorPlugin(name = "NativeInk")
class NativeInkPlugin : Plugin(), InProgressStrokesFinishedListener {

    private data class NormPoint(val x: Float, val y: Float, val p: Float, val t: Float)

    private data class PendingStrokeMeta(
        val jsId: String,
        val pageId: String,
        val tool: String,
        val colorHex: String,
        val sizeCss: Float,
        val points: MutableList<NormPoint>,
    )

    private val mainHandler = Handler(Looper.getMainLooper())
    private var overlayContainer: FrameLayout? = null
    private var inkView: InProgressStrokesView? = null
    private var predictor: MotionEventPredictor? = null

    private var enabled = false
    private var stylusOnly = false
    private var activePageId = ""
    private var activeTool = "pen"
    private var activeColorHex = "#4A3540"
    private var activeDisplayColorHex = "#4A3540"
    private var activeSizeCss = 3.5f

    // Full A4 page rect in CSS px (used to normalize points 0..1 across the entire page)
    private var pageLeftCss = 0f
    private var pageTopCss = 0f
    private var pageWidthCss = 1f
    private var pageHeightCss = 1f

    // Viewport dimensions in CSS px
    private var viewportWidthCss = 1f
    private var viewportHeightCss = 1f

    // Clipped visible overlay rect in CSS px
    private var clipLeftCss = 0f
    private var clipTopCss = 0f
    private var clipWidthCss = 0f
    private var clipHeightCss = 0f

    private var activeStrokeId: InProgressStrokeId? = null
    private var activePointerId: Int = -1
    private var activeIsErasing = false
    private var activeMeta: PendingStrokeMeta? = null

    private val finishedMetaMap = ConcurrentHashMap<InProgressStrokeId, PendingStrokeMeta>()
    private val jsIdToInkId = ConcurrentHashMap<String, InProgressStrokeId>()
    private val cleanupRunnables = ConcurrentHashMap<InProgressStrokeId, Runnable>()

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        val ret = JSObject()
        ret.put("available", true)
        ret.put("engine", "androidx.ink-1.0.0")
        ret.put("motionPrediction", true)
        call.resolve(ret)
    }

    @PluginMethod
    fun configure(call: PluginCall) {
        enabled = call.getBoolean("enabled", true) ?: true
        stylusOnly = call.getBoolean("stylusOnly", false) ?: false
        activePageId = call.getString("pageId", "") ?: ""
        activeTool = call.getString("tool", "pen") ?: "pen"
        activeColorHex = call.getString("color", "#4A3540") ?: "#4A3540"
        activeDisplayColorHex = call.getString("displayColor", activeColorHex) ?: activeColorHex
        activeSizeCss = (call.getDouble("size", 3.5) ?: 3.5).toFloat()

        readRects(call)

        mainHandler.post {
            if (!enabled || clipWidthCss < 4f || clipHeightCss < 4f) {
                hideOverlayInternal()
            } else {
                ensureOverlayAttached()
                applyOverlayLayout()
                overlayContainer?.visibility = View.VISIBLE
            }
            call.resolve()
        }
    }

    @PluginMethod
    fun updateRect(call: PluginCall) {
        val visible = call.getBoolean("visible", true) ?: true
        readRects(call)
        mainHandler.post {
            if (!enabled || !visible || clipWidthCss < 4f || clipHeightCss < 4f) {
                overlayContainer?.visibility = View.GONE
            } else {
                ensureOverlayAttached()
                applyOverlayLayout()
                overlayContainer?.visibility = View.VISIBLE
            }
            call.resolve()
        }
    }

    @PluginMethod
    fun hide(call: PluginCall) {
        enabled = false
        mainHandler.post {
            hideOverlayInternal()
            call.resolve()
        }
    }

    @PluginMethod
    fun ackStroke(call: PluginCall) {
        val jsId = call.getString("strokeId", "") ?: ""
        val inkId = jsIdToInkId.remove(jsId)
        if (inkId != null) {
            cleanupRunnables.remove(inkId)?.let { mainHandler.removeCallbacks(it) }
            finishedMetaMap.remove(inkId)
            mainHandler.post {
                inkView?.removeFinishedStrokes(setOf(inkId))
            }
        }
        call.resolve()
    }

    private fun readRects(call: PluginCall) {
        pageLeftCss = (call.getDouble("pageLeft", pageLeftCss.toDouble()) ?: 0.0).toFloat()
        pageTopCss = (call.getDouble("pageTop", pageTopCss.toDouble()) ?: 0.0).toFloat()
        pageWidthCss = max(1f, (call.getDouble("pageWidth", pageWidthCss.toDouble()) ?: 1.0).toFloat())
        pageHeightCss = max(1f, (call.getDouble("pageHeight", pageHeightCss.toDouble()) ?: 1.0).toFloat())

        viewportWidthCss = max(1f, (call.getDouble("viewportWidth", viewportWidthCss.toDouble()) ?: 1.0).toFloat())
        viewportHeightCss = max(1f, (call.getDouble("viewportHeight", viewportHeightCss.toDouble()) ?: 1.0).toFloat())

        clipLeftCss = (call.getDouble("clipLeft", clipLeftCss.toDouble()) ?: 0.0).toFloat()
        clipTopCss = (call.getDouble("clipTop", clipTopCss.toDouble()) ?: 0.0).toFloat()
        clipWidthCss = max(0f, (call.getDouble("clipWidth", clipWidthCss.toDouble()) ?: 0.0).toFloat())
        clipHeightCss = max(0f, (call.getDouble("clipHeight", clipHeightCss.toDouble()) ?: 0.0).toFloat())
    }

    private fun cssScale(): Pair<Float, Float> {
        val wv = bridge?.webView ?: return 1f to 1f
        val sx = if (wv.width > 0) wv.width.toFloat() / viewportWidthCss else bridge.activity.resources.displayMetrics.density
        val sy = if (wv.height > 0) wv.height.toFloat() / viewportHeightCss else bridge.activity.resources.displayMetrics.density
        return sx to sy
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun ensureOverlayAttached() {
        if (overlayContainer != null && inkView != null) return
        val wv = bridge?.webView ?: return
        val parent = wv.parent as? ViewGroup ?: return

        val container = FrameLayout(bridge.activity).apply {
            isClickable = false
            isFocusable = false
            clipChildren = true
            clipToPadding = true
            setBackgroundColor(Color.TRANSPARENT)
        }

        val strokesView = InProgressStrokesView(bridge.activity).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            eagerInit()
            addFinishedStrokesListener(this@NativeInkPlugin)
        }

        container.addView(strokesView)
        val motionPredictor = MotionEventPredictor.newInstance(container)

        container.setOnTouchListener { view, event ->
            handleOverlayTouch(view, strokesView, motionPredictor, event)
        }

        val lp = FrameLayout.LayoutParams(0, 0)
        parent.addView(container, lp)

        overlayContainer = container
        inkView = strokesView
        predictor = motionPredictor
    }

    private fun applyOverlayLayout() {
        val container = overlayContainer ?: return
        val wv = bridge?.webView ?: return
        val (sx, sy) = cssScale()

        val lp = (container.layoutParams as? FrameLayout.LayoutParams) ?: FrameLayout.LayoutParams(0, 0)
        val targetW = max(0, (clipWidthCss * sx).toInt())
        val targetH = max(0, (clipHeightCss * sy).toInt())
        val targetLeft = wv.left + (clipLeftCss * sx).toInt()
        val targetTop = wv.top + (clipTopCss * sy).toInt()

        if (lp.width != targetW || lp.height != targetH || lp.leftMargin != targetLeft || lp.topMargin != targetTop) {
            lp.width = targetW
            lp.height = targetH
            lp.leftMargin = targetLeft
            lp.topMargin = targetTop
            container.layoutParams = lp
        }
    }

    private fun hideOverlayInternal() {
        cancelActiveStroke(null)
        overlayContainer?.visibility = View.GONE
    }

    private fun buildBrush(): Brush {
        val (sx, _) = cssScale()
        val baseColor = try {
            Color.parseColor(activeDisplayColorHex)
        } catch (_: IllegalArgumentException) {
            Color.parseColor("#4A3540")
        }

        return when (activeTool) {
            "highlighter" -> {
                val hlColor = Color.argb(
                    82,
                    Color.red(baseColor),
                    Color.green(baseColor),
                    Color.blue(baseColor)
                )
                Brush.createWithColorIntArgb(
                    family = StockBrushes.highlighter(),
                    colorIntArgb = hlColor,
                    size = max(14f, activeSizeCss * 3.8f) * sx,
                    epsilon = 0.25f
                )
            }
            "fountain" -> Brush.createWithColorIntArgb(
                family = StockBrushes.pressurePen(),
                colorIntArgb = baseColor,
                size = max(2f, activeSizeCss * 1.4f) * sx,
                epsilon = 0.1f
            )
            else -> Brush.createWithColorIntArgb(
                family = StockBrushes.pressurePen(),
                colorIntArgb = baseColor,
                size = max(1.5f, activeSizeCss) * sx,
                epsilon = 0.12f
            )
        }
    }

    private fun toNormPoint(event: MotionEvent, pointerIndex: Int): NormPoint {
        val (sx, sy) = cssScale()
        val cssX = clipLeftCss + (event.getX(pointerIndex) / max(0.01f, sx))
        val cssY = clipTopCss + (event.getY(pointerIndex) / max(0.01f, sy))
        val nx = ((cssX - pageLeftCss) / pageWidthCss).coerceIn(0f, 1f)
        val ny = ((cssY - pageTopCss) / pageHeightCss).coerceIn(0f, 1f)
        val toolType = event.getToolType(pointerIndex)
        val p = if (toolType == MotionEvent.TOOL_TYPE_STYLUS && event.getPressure(pointerIndex) > 0f) {
            event.getPressure(pointerIndex).coerceIn(0.05f, 1f)
        } else {
            0.5f
        }
        val tiltRad = if (toolType == MotionEvent.TOOL_TYPE_STYLUS) {
            event.getAxisValue(MotionEvent.AXIS_TILT, pointerIndex)
        } else {
            0f
        }
        // Normalize tilt radians (0..~1.05 rad / 60 deg) into 0..1
        val t = (tiltRad / 1.0472f).coerceIn(0f, 1f)
        return NormPoint(nx, ny, p, t)
    }

    private fun handleOverlayTouch(
        view: View,
        strokesView: InProgressStrokesView,
        motionPredictor: MotionEventPredictor,
        event: MotionEvent
    ): Boolean {
        if (!enabled) return false

        val actionIdx = event.actionIndex
        val toolType = event.getToolType(actionIdx)
        val isStylus = toolType == MotionEvent.TOOL_TYPE_STYLUS || toolType == MotionEvent.TOOL_TYPE_ERASER
        val isFinger = toolType == MotionEvent.TOOL_TYPE_FINGER

        // True OS-level Palm Rejection / Stylus-Only mode:
        // Fingers pass straight through to WebView for native 1-finger scroll & 2-finger pinch-zoom!
        if (stylusOnly && isFinger) {
            return false
        }

        // Auto-enable Stylus-Only mode the first time a real stylus touches the screen!
        if (!stylusOnly && isStylus && event.actionMasked == MotionEvent.ACTION_DOWN) {
            stylusOnly = true
            notifyListeners("stylusDetected", JSObject())
        }

        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                // Ignore a secondary finger if stylus stroke is already active
                if (activeStrokeId != null) return false

                // Request unbuffered event dispatch for ultra-low latency (~1-5 ms)
                view.requestUnbufferedDispatch(event)
                motionPredictor.record(event)

                activePointerId = event.getPointerId(actionIdx)

                val eraserButtonPressed =
                    toolType == MotionEvent.TOOL_TYPE_ERASER ||
                        (event.buttonState and MotionEvent.BUTTON_STYLUS_PRIMARY) != 0

                if (eraserButtonPressed) {
                    activeIsErasing = true
                    emitEraseEvent(toNormPoint(event, actionIdx), "start")
                    return true
                }

                activeIsErasing = false
                val brush = buildBrush()
                val jsId = "nst-${System.currentTimeMillis()}-${(Math.random() * 10000).toInt()}"
                val meta = PendingStrokeMeta(
                    jsId = jsId,
                    pageId = activePageId,
                    tool = activeTool,
                    colorHex = activeColorHex,
                    sizeCss = activeSizeCss,
                    points = mutableListOf(toNormPoint(event, actionIdx))
                )
                activeMeta = meta
                activeStrokeId = strokesView.startStroke(event, activePointerId, brush)
                return true
            }

            MotionEvent.ACTION_POINTER_DOWN -> {
                // If a second finger lands while not stylus-only, cancel stray mark so pinch-zoom works
                if (activeMeta != null && isFinger && !stylusOnly) {
                    cancelActiveStroke(event)
                    return false
                }
                return activeStrokeId != null || activeIsErasing
            }

            MotionEvent.ACTION_MOVE -> {
                val ptrIdx = event.findPointerIndex(activePointerId)
                if (ptrIdx < 0) return false

                if (activeIsErasing) {
                    emitEraseEvent(toNormPoint(event, ptrIdx), "move")
                    return true
                }

                val strokeId = activeStrokeId ?: return false
                val meta = activeMeta ?: return false

                // Append high-frequency historical points for razor-smooth vector curve export
                val (sx, sy) = cssScale()
                for (h in 0 until event.historySize) {
                    val cssX = clipLeftCss + (event.getHistoricalX(ptrIdx, h) / max(0.01f, sx))
                    val cssY = clipTopCss + (event.getHistoricalY(ptrIdx, h) / max(0.01f, sy))
                    val nx = ((cssX - pageLeftCss) / pageWidthCss).coerceIn(0f, 1f)
                    val ny = ((cssY - pageTopCss) / pageHeightCss).coerceIn(0f, 1f)
                    val hp = if (event.getToolType(ptrIdx) == MotionEvent.TOOL_TYPE_STYLUS && event.getHistoricalPressure(ptrIdx, h) > 0f) {
                        event.getHistoricalPressure(ptrIdx, h).coerceIn(0.05f, 1f)
                    } else 0.5f
                    val ht = if (event.getToolType(ptrIdx) == MotionEvent.TOOL_TYPE_STYLUS) {
                        (event.getHistoricalAxisValue(MotionEvent.AXIS_TILT, ptrIdx, h) / 1.0472f).coerceIn(0f, 1f)
                    } else 0f
                    meta.points.add(NormPoint(nx, ny, hp, ht))
                }
                meta.points.add(toNormPoint(event, ptrIdx))

                motionPredictor.record(event)
                val predicted = motionPredictor.predict()
                try {
                    strokesView.addToStroke(event, activePointerId, strokeId, predicted)
                } finally {
                    predicted?.recycle()
                }
                return true
            }

            MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP -> {
                if (event.getPointerId(actionIdx) != activePointerId) {
                    return activeStrokeId != null || activeIsErasing
                }

                if (activeIsErasing) {
                    emitEraseEvent(toNormPoint(event, actionIdx), "end")
                    activeIsErasing = false
                    activePointerId = -1
                    return true
                }

                val strokeId = activeStrokeId ?: return false
                val meta = activeMeta
                if (meta != null) {
                    meta.points.add(toNormPoint(event, actionIdx))
                    finishedMetaMap[strokeId] = meta
                    jsIdToInkId[meta.jsId] = strokeId
                }

                strokesView.finishStroke(event, activePointerId, strokeId)
                activeStrokeId = null
                activeMeta = null
                activePointerId = -1
                return true
            }

            MotionEvent.ACTION_CANCEL -> {
                if (activeIsErasing) {
                    emitEraseEvent(NormPoint(0f, 0f, 0.5f, 0f), "end")
                    activeIsErasing = false
                    activePointerId = -1
                    return false
                }
                cancelActiveStroke(event)
                return false
            }
        }

        return false
    }

    private fun cancelActiveStroke(event: MotionEvent?) {
        val strokeId = activeStrokeId ?: return
        activeStrokeId = null
        activeMeta = null
        activePointerId = -1
        try {
            if (event != null) {
                inkView?.cancelStroke(strokeId, event)
            } else {
                inkView?.cancelStroke(strokeId)
            }
        } catch (_: Throwable) {
            // Safe guard if view was detached
        }
    }

    private fun emitEraseEvent(pt: NormPoint, phase: String) {
        val data = JSObject()
        data.put("pageId", activePageId)
        data.put("x", pt.x.toDouble())
        data.put("y", pt.y.toDouble())
        data.put("phase", phase)
        notifyListeners("eraserEvent", data)
    }

    override fun onStrokesFinished(strokes: Map<InProgressStrokeId, Stroke>) {
        for ((inkId, _) in strokes) {
            val meta = finishedMetaMap[inkId]
            if (meta != null) {
                val payload = JSObject()
                payload.put("id", meta.jsId)
                payload.put("pageId", meta.pageId)
                payload.put("tool", meta.tool)
                payload.put("color", meta.colorHex)
                payload.put("size", meta.sizeCss.toDouble())

                val ptsArr = JSArray()
                for (pt in meta.points) {
                    val obj = JSObject()
                    obj.put("x", pt.x.toDouble())
                    obj.put("y", pt.y.toDouble())
                    obj.put("p", pt.p.toDouble())
                    if (pt.t > 0.01f) {
                        obj.put("t", pt.t.toDouble())
                    }
                    ptsArr.put(obj)
                }
                payload.put("points", ptsArr)
                notifyListeners("strokeFinished", payload)

                // Safety cleanup in case WebView doesn't ack in time (prevents stuck wet ink)
                val cleanup = Runnable {
                    jsIdToInkId.remove(meta.jsId)
                    finishedMetaMap.remove(inkId)
                    cleanupRunnables.remove(inkId)
                    inkView?.removeFinishedStrokes(setOf(inkId))
                }
                cleanupRunnables[inkId] = cleanup
                mainHandler.postDelayed(cleanup, 450L)
            } else {
                inkView?.removeFinishedStrokes(setOf(inkId))
            }
        }
    }

    override fun handleOnDestroy() {
        mainHandler.post {
            cleanupRunnables.values.forEach { mainHandler.removeCallbacks(it) }
            cleanupRunnables.clear()
            finishedMetaMap.clear()
            jsIdToInkId.clear()
            inkView?.removeFinishedStrokesListener(this)
            val container = overlayContainer
            if (container != null) {
                (container.parent as? ViewGroup)?.removeView(container)
            }
            overlayContainer = null
            inkView = null
            predictor = null
        }
        super.handleOnDestroy()
    }
}
