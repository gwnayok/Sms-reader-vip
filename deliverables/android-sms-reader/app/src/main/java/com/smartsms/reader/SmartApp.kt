package com.smartsms.reader

import android.app.Application
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.smartsms.reader.data.LocalStore

class SmartApp : Application() {
    override fun onCreate() {
        super.onCreate()
        val cfg = LocalStore(this).config()
        if (cfg["api"].isNullOrBlank() || cfg["app"].isNullOrBlank() || cfg["db"].isNullOrBlank() || cfg["project"].isNullOrBlank()) return
        if (FirebaseApp.getApps(this).isNotEmpty()) return
        val options = FirebaseOptions.Builder()
            .setApiKey(cfg.getValue("api"))
            .setApplicationId(cfg.getValue("app"))
            .setDatabaseUrl(cfg.getValue("db"))
            .setProjectId(cfg.getValue("project"))
            .build()
        FirebaseApp.initializeApp(this, options)
    }
}
