package com.smartsms.reader

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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
import com.smartsms.reader.sms.SmsSender

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { App(this) }
    }
}

@Composable
private fun App(activity: MainActivity) {
    var tab by remember { mutableStateOf(0) }
    val titles = listOf("Setup", "Send SMS", "Update")
    MaterialTheme {
        Column(modifier = Modifier.fillMaxSize().padding(16.dp)) {
            Text("Smart SMS Reader", style = MaterialTheme.typography.headlineSmall)
            Spacer(Modifier.height(8.dp))
            TabRow(selectedTabIndex = tab) {
                titles.forEachIndexed { index, title ->
                    Tab(selected = tab == index, onClick = { tab = index }, text = { Text(title) })
                }
            }
            Spacer(Modifier.height(12.dp))
            Box(modifier = Modifier.fillMaxWidth().weight(1f)) {
                when (tab) {
                    0 -> SetupScreen(activity)
                    1 -> SendSmsScreen(activity)
                    else -> UpdateScreen(activity)
                }
            }
        }
    }
}

@Composable
private fun SetupScreen(activity: MainActivity) {
    val store = remember { LocalStore(activity) }
    val cfg = remember { store.config() }
    var url by remember { mutableStateOf(cfg.getValue("db")) }
    var project by remember { mutableStateOf(cfg.getValue("project")) }
    var api by remember { mutableStateOf(cfg.getValue("api")) }
    var appId by remember { mutableStateOf(cfg.getValue("app")) }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var status by remember { mutableStateOf("Not tested") }
    var monitoring by remember { mutableStateOf(store.monitoringEnabled()) }
    var pending by remember { mutableStateOf(EvidenceUploader.pendingCount(activity)) }
    var smsGranted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(activity, Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED
        )
    }
    val receiveSmsPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        smsGranted = granted
        store.log(if (granted) "SMS permission granted" else "SMS permission denied")
    }

    LaunchedEffect(Unit) {
        EvidenceUploader.flush(activity)
        pending = EvidenceUploader.pendingCount(activity)
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text("SMS is read only after you allow it. The phone uploads evidence to smsReader/receivedTransactions and never writes a wallet.")
        Text("Pending offline uploads: $pending")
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
                EvidenceUploader.flush(activity)
                pending = EvidenceUploader.pendingCount(activity)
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
        Button(onClick = { receiveSmsPermission.launch(Manifest.permission.RECEIVE_SMS) }) { Text("Allow incoming SMS") }
        Button(onClick = {
            monitoring = !monitoring
            store.setMonitoring(monitoring)
        }) { Text(if (monitoring) "Disable SMS monitoring" else "Enable SMS monitoring") }
        Text("Recent financial SMS stay on this phone. Ordinary and OTP messages are not listed or uploaded.")
        store.history().take(12).forEach { item ->
            Text("${item.optString("provider")} ${item.optString("status")} ${item.optString("trx")} ${item.optString("amount")}")
        }
    }
}

@Composable
private fun SendSmsScreen(activity: MainActivity) {
    var phone by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    var status by remember { mutableStateOf("") }
    var failed by remember { mutableStateOf(false) }

    fun sendNow() {
        SmsSender.send(activity, phone, message)
            .onSuccess {
                failed = false
                status = "SMS sent to ${SmsSender.normalizePhone(phone) ?: phone.trim()}."
            }
            .onFailure {
                failed = true
                status = "SMS failed: ${it.message ?: "unknown error"}"
            }
    }

    val sendSmsPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            sendNow()
        } else {
            failed = true
            status = "SMS failed: SEND_SMS permission was denied."
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text("Send a custom SMS", style = MaterialTheme.typography.titleLarge)
        Text("Enter a phone number and a message. The phone sends the SMS only when you tap Send.")
        OutlinedTextField(phone, { phone = it }, label = { Text("Phone number") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(message, { message = it }, label = { Text("Message") }, modifier = Modifier.fillMaxWidth())
        Text("${message.length} characters")
        Button(onClick = {
            if (phone.isBlank() || message.isBlank()) {
                failed = true
                status = "SMS failed: enter a phone number and a message."
                return@Button
            }
            if (SmsSender.normalizePhone(phone) == null) {
                failed = true
                status = "SMS failed: enter a valid phone number with 6 to 15 digits."
                return@Button
            }
            if (ContextCompat.checkSelfPermission(activity, Manifest.permission.SEND_SMS) == PackageManager.PERMISSION_GRANTED) {
                sendNow()
            } else {
                sendSmsPermission.launch(Manifest.permission.SEND_SMS)
            }
        }) { Text("Send") }
        if (status.isNotBlank()) {
            Text(status, color = if (failed) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
        }
    }
}

@Composable
private fun UpdateScreen(activity: MainActivity) {
    var pending by remember { mutableStateOf(EvidenceUploader.pendingCount(activity)) }
    var status by remember { mutableStateOf("") }
    val version = remember {
        try {
            activity.packageManager.getPackageInfo(activity.packageName, 0).versionName ?: "unknown"
        } catch (e: Exception) {
            "unknown"
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text("Updates", style = MaterialTheme.typography.titleLarge)
        Text("Installed version: $version")
        Text("New builds are posted on the project's GitHub Releases page. Download the newest app-release.apk and install it over this app.")
        Button(onClick = { openLatestRelease(activity) }) { Text("Check for update") }
        Spacer(Modifier.height(8.dp))
        Text("Offline upload queue", style = MaterialTheme.typography.titleMedium)
        Text("$pending payment records are waiting on this phone.")
        Button(onClick = {
            EvidenceUploader.flush(activity)
            status = "Upload check started. Records upload only when Firebase and internet are available."
        }) { Text("Try upload now") }
        OutlinedButton(onClick = { pending = EvidenceUploader.pendingCount(activity) }) { Text("Refresh queue count") }
        if (status.isNotBlank()) Text(status)
        Spacer(Modifier.height(8.dp))
        Text("The phone never writes a wallet. It only sends payment SMS evidence to smsReader/receivedTransactions.")
    }
}

private fun openLatestRelease(context: Context) {
    try {
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://github.com/gwnayok/Sms-reader-vip/releases/latest")))
    } catch (e: Exception) {
        Toast.makeText(context, "No browser found to open the release page.", Toast.LENGTH_LONG).show()
    }
}
