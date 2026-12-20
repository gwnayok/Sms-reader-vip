package com.smartsms.reader

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.database.FirebaseDatabase
import com.smartsms.reader.data.LocalStore
import com.smartsms.reader.firebase.EvidenceUploader

class MainActivity : ComponentActivity() {
    private val permission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        LocalStore(this).log(if (granted) "SMS permission granted" else "SMS permission denied")
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { Home(this) }
    }

    fun askSms() {
        permission.launch(Manifest.permission.RECEIVE_SMS)
    }
}

@androidx.compose.runtime.Composable
private fun Home(activity: MainActivity) {
    val store = remember { LocalStore(activity) }
    val cfg = store.config()
    var url by remember { mutableStateOf(cfg.getValue("db")) }
    var project by remember { mutableStateOf(cfg.getValue("project")) }
    var api by remember { mutableStateOf(cfg.getValue("api")) }
    var appId by remember { mutableStateOf(cfg.getValue("app")) }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var status by remember { mutableStateOf("Not tested") }
    var monitoring by remember { mutableStateOf(store.monitoringEnabled()) }
    val smsGranted = ContextCompat.checkSelfPermission(activity, Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED

    LaunchedEffect(Unit) { EvidenceUploader.flush(activity) }

    MaterialTheme {
        Column(
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("Smart SMS Reader", style = MaterialTheme.typography.headlineSmall)
            Text("SMS is read only after you allow it. The phone uploads evidence to smsReader/receivedTransactions and never writes a wallet.")
            OutlinedTextField(url, { url = it }, label = { Text("Database URL") }, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(project, { project = it }, label = { Text("Project ID") })
            OutlinedTextField(api, { api = it }, label = { Text("API key") })
            OutlinedTextField(appId, { appId = it }, label = { Text("App ID") })
            Button(onClick = {
                if (!url.startsWith("https://") || project.isBlank() || api.length < 20 || !appId.contains(":")) {
                    status = "Configuration is incomplete."
                    return@Button
                }
                store.saveConfig(url.trim(), project.trim(), api.trim(), appId.trim())
                status = "Saved on this phone. Restart the app so Firebase initializes with it."
            }) { Text("Save configuration") }
            OutlinedTextField(email, { email = it }, label = { Text("Admin email") })
            OutlinedTextField(password, { password = it }, label = { Text("Admin password") })
            Button(onClick = {
                if (FirebaseApp.getApps(activity).isEmpty()) {
                    status = "Save configuration, then restart the app before connecting to Firebase."
                    return@Button
                }
                FirebaseAuth.getInstance().signInWithEmailAndPassword(email.trim(), password).addOnCompleteListener { task ->
                    status = if (task.isSuccessful) "Signed in. Checking admin access." else task.exception?.message ?: "Sign-in failed"
                    val uid = FirebaseAuth.getInstance().currentUser?.uid ?: return@addOnCompleteListener
                    FirebaseDatabase.getInstance().reference.child("smsReader").child("adminUsers").child(uid).get()
                        .addOnSuccessListener { snap ->
                            status = if (snap.getValue(Boolean::class.java) == true) "Admin access confirmed." else "Signed in, but this user is not in smsReader/adminUsers."
                        }
                        .addOnFailureListener { status = "Permission denied. Rules did not allow this read." }
                }
            }) { Text("Connect Firebase") }
            Button(onClick = {
                if (FirebaseApp.getApps(activity).isEmpty()) {
                    status = "Save configuration, then restart the app before testing Firebase."
                    return@Button
                }
                val user = FirebaseAuth.getInstance().currentUser
                if (user == null) { status = "Sign in before testing."; return@Button }
                FirebaseDatabase.getInstance().reference.child("smsReader").child("appSettings").get()
                    .addOnSuccessListener { status = "Connection test reached smsReader/appSettings." }
                    .addOnFailureListener { status = it.message ?: "Connection test failed" }
            }) { Text("Test connection") }
            Button(onClick = {
                if (FirebaseApp.getApps(activity).isNotEmpty()) FirebaseAuth.getInstance().signOut()
                status = "Disconnected on this phone. The local config remains until you clear it."
            }) { Text("Disconnect") }
            Text(status)
            Text(if (smsGranted) "SMS permission: granted" else "SMS permission: not granted")
            Button(onClick = { activity.askSms() }) { Text("Allow incoming SMS") }
            Button(onClick = {
                monitoring = !monitoring
                store.setMonitoring(monitoring)
            }) { Text(if (monitoring) "Disable SMS monitoring" else "Enable SMS monitoring") }
            Text("Recent financial SMS stay on this phone. Ordinary and OTP messages are not listed.")
            store.history().take(12).forEach { item ->
                Text("${item.optString("provider")} ${item.optString("status")} ${item.optString("trx")} ${item.optString("amount")}")
            }
        }
    }
}
