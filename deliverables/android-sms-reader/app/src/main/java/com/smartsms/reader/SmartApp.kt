package com.smartsms.reader

import android.app.Application
import android.net.ConnectivityManager
import android.net.Network
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.auth.FirebaseAuth
import com.smartsms.reader.data.LocalStore
import com.smartsms.reader.firebase.EvidenceUploader

class SmartApp : Application() {
    override fun onCreate() {
        super.onCreate()
        val cfg = LocalStore(this).config()
        val hasConfig = !cfg["api"].isNullOrBlank() && !cfg["app"].isNullOrBlank() &&
            !cfg["db"].isNullOrBlank() && !cfg["project"].isNullOrBlank()
        if (hasConfig && FirebaseApp.getApps(this).isEmpty()) {
            val options = FirebaseOptions.Builder()
                .setApiKey(cfg.getValue("api"))
                .setApplicationId(cfg.getValue("app"))
                .setDatabaseUrl(cfg.getValue("db"))
                .setProjectId(cfg.getValue("project"))
                .build()
            FirebaseApp.initializeApp(this, options)
        }
        if (FirebaseApp.getApps(this).isNotEmpty()) {
            FirebaseAuth.getInstance().addAuthStateListener { auth ->
                if (auth.currentUser != null) EvidenceUploader.flush(this)
            }
        }
        registerNetworkCallback()
        EvidenceUploader.flush(this)
    }

    private fun registerNetworkCallback() {
        val cm = getSystemService(ConnectivityManager::class.java) ?: return
        try {
            cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    Thread { EvidenceUploader.flush(this@SmartApp) }.start()
                }
            })
        } catch (e: Exception) {
            LocalStore(this).log("Network watcher could not start: ${e.message}")
        }
    }
}
