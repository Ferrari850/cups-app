plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The version shown in More > Delivery robot. CI sets ROBOT_VERSION_CODE to the build number.
val buildNo = (System.getenv("ROBOT_VERSION_CODE") ?: "1").toInt()

android {
    namespace = "ae.cupscafe.robot"
    compileSdk = 35

    defaultConfig {
        applicationId = "ae.cupscafe.robot"
        minSdk = 26
        targetSdk = 35
        versionCode = buildNo
        versionName = "1.0.$buildNo"
    }

    // Signed with the key kept in this folder, so every new build installs over the old one.
    // It is a private, side-loaded app (not on the Play Store).
    signingConfigs {
        create("cups") {
            storeFile = file("cups-robot.keystore")
            storePassword = "cupsrobot"
            keyAlias = "cupsrobot"
            keyPassword = "cupsrobot"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("cups")
        }
        debug {
            signingConfig = signingConfigs.getByName("cups")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}
