package com.optimizer

import android.app.Activity
import android.os.Bundle
import android.widget.ScrollView
import android.widget.TextView
import android.graphics.Color
import android.view.ViewGroup
import android.util.TypedValue

class CrashActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val message = intent?.getStringExtra("msg") ?: Diag.lastCrash(this) ?: "Unknown crash"
        val scroll = ScrollView(this)
        scroll.setBackgroundColor(Color.parseColor("#070907"))
        val tv = TextView(this)
        val pad = (16 * resources.displayMetrics.density).toInt()
        tv.setPadding(pad, pad * 2, pad, pad)
        tv.setTextColor(Color.parseColor("#F5F5F0"))
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        tv.setTextIsSelectable(true)
        tv.text = "QuickRecharge crashed. Copy this and send to developer:\n\n" + message
        scroll.addView(tv, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        setContentView(scroll)
        window.decorView.setBackgroundColor(Color.parseColor("#070907"))
        SystemBars.padContent(this)
    }
}
