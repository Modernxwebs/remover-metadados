---
title: "How to View Photo Metadata on iPhone, Android, Windows & Mac: Step-by-Step Guide"
seoTitle: "How to View Photo Metadata on Phone & PC (EXIF & GPS)"
description: "Learn how to view EXIF metadata and GPS location in photos on iPhone, Android, Windows, and Mac. Understand every field and verify cleaned copies before sharing."
pubDate: 2026-11-15
author: "Modern X Webs"
authorRole: "Project team"
category: "Photos & Images"
categorySlug: "photos-images"
tags: ["Metadata", "EXIF", "GPS", "iPhone", "Android", "Windows", "Mac", "Digital Privacy"]
lang: "en"
readTime: "9 min read"
featured: false
draft: false
coverIcon: "camera"
coverImage: "/images/blog/como-ver-metadados-de-uma-foto.jpg"
coverAlt: "Illustration of a smartphone and desktop monitor inspecting EXIF photo metadata and GPS coordinates with a magnifying glass"
translationId: "como-ver-metadados-de-uma-foto"
relatedPosts: ["what-is-exif-metadata-complete-guide", "batch-remove-photo-metadata"]
faq:
  heading: "Photo metadata FAQs"
  items:
    - question: "Can I view photo metadata online without uploading the photo?"
      answer: "Yes. With a client-side tool like the Metadata Viewer, your browser reads the file locally in memory without uploading the image content to a remote server."
    - question: "If Google Photos shows a map, is GPS definitely embedded in the file?"
      answer: "Not always. Google Photos can display an 'Estimated location' derived from Location History, visual landmark recognition, or shared albums even when no GPS coordinates are stored in the file's EXIF header. Always inspect the actual exported file before sharing."
    - question: "Does the Windows 'Remove Properties and Personal Information' link remove all metadata?"
      answer: "Not reliably. It can leave behind embedded thumbnails, XMP streams, or fail silently on newer formats like HEIC and WebP. Inspect the resulting copy afterward with a dedicated viewer or ExifTool."
    - question: "Why does a photo sometimes have no EXIF or GPS metadata?"
      answer: "Common reasons include camera location permissions being turned off, messaging apps or social platforms stripping metadata during standard uploads, screenshots creating a brand-new image file, or prior cleanup by a metadata remover."
---

Took a photo on your phone—or received an image on your computer—and want to know exactly what hidden data is attached to it? Or maybe you want to be sure a picture taken at home does not expose your street address before posting it online?

Almost every photo captured by a modern smartphone (iPhone, Samsung Galaxy, Google Pixel, Xiaomi, Motorola) or digital camera embeds an invisible technical header called **EXIF metadata (*Exchangeable Image File Format*)**. Those tags store the exact date and second the shutter fired, the device model, the lens and exposure settings, and very often **satellite GPS coordinates accurate to just a few meters**.

In this practical guide, you will learn **how to view photo metadata on iPhone, Android, Windows, and Mac**, understand the critical difference between what gallery apps *display* and what is *actually embedded* in the file, and verify a cleaned copy before sending it to anyone.

---

## Quick Answer: The Fastest Way to View Photo Metadata on Any Device

If you do not want to dig through system menus—or you need to inspect a file's full EXIF, IPTC, XMP, and GPS fields right away—the fastest option is our free **[Online Metadata Viewer](/en/metadata-viewer/)**.

| Device / System | Quick Native Method | What It Shows |
| :--- | :--- | :--- |
| **Any device (Web)** | Drop the photo **anywhere on the screen** in the **[Metadata Viewer](/en/metadata-viewer/)** | Full EXIF, interactive GPS map (opt-in), IPTC, XMP, zero file upload |
| **iPhone / iPad (iOS)** | Open the photo and tap the **"i" (Info) button** or swipe up | Camera, lens, ISO, shutter speed, Apple Maps thumbnail |
| **Android (Google Photos)** | Open the photo and **swipe up** | Date, camera details, resolution, map (if GPS or estimate exists) |
| **Android (Samsung Gallery)** | Open the photo and tap **Info ("i")** or swipe up | Date, device model, lens settings, and map preview |
| **Windows 11 / 10** | Right-click the file > **Properties > Details tab** | Structured table of camera properties and GPS coordinates |
| **Mac (macOS)** | Open in **Preview** > press `Command + I` | Inspector panel with dedicated Exif, GPS, and TIFF tabs |

> **Local-first privacy**: Our viewer parses files directly in your browser using local JavaScript and lets you **drag and drop files anywhere in the window**—no aiming at a tiny upload box. File contents are not uploaded for processing. The site itself uses normal web hosting, optional analytics, and external fonts; map previews share coordinates only if you choose to load them. See the [privacy policy](/en/privacy/).

---

## How to View Photo Metadata on Android

On Android, the steps depend on your default gallery app. The two most common are **Google Photos** (standard on Pixel, Motorola, Xiaomi, and many other devices) and **Samsung Gallery** (on Galaxy phones and tablets).

![Side-by-side illustration comparing photo metadata inspection on a smartphone and in Windows Photo Properties on a desktop computer](/images/blog/view-photo-metadata-mobile-pc.jpg)

### 1. In Google Photos

1. Open **Google Photos**.
2. Tap the photo you want to inspect.
3. **Swipe up** on the screen—or tap the **three-dot menu (⋮)** in the top-right corner.
4. The info sheet shows:
   - **Date and time**: Capture timestamp.
   - **Filename and resolution**: For example, `IMG_20260315_142030.jpg`, `12 MP • 4032 × 3024`.
   - **Camera details**: Make and model (e.g., `Google Pixel 9 Pro`), aperture (`f/1.68`), shutter speed (`1/500s`), focal length (`6.9 mm`), and ISO (`ISO 50`).
   - **Location map**: If location data is present or estimated, a map pin shows where the shot was taken.

### 2. In Samsung Gallery (One UI)

1. Open the native **Gallery** app.
2. Select the photo.
3. Swipe up or tap the **Info icon ("i")**.
4. You will see the technical capture fields, timestamp, and a mini-map.
5. Samsung also includes an **Edit** button next to the details so you can adjust or remove basic location information before sharing.

---

## The Big Android Catch: App Display ≠ Embedded File Metadata

Here is one of the most overlooked facts about Android photo privacy: **the location shown inside Google Photos is not always physically saved inside the image file**.

As documented in [Google Photos Help](https://support.google.com/photos/answer/6153599?co=GENIE.Platform%3DAndroid&hl=en), Google Photos can **estimate a photo's location** using account signals and cloud models even when your camera's GPS permission was turned off.

### How Google Photos Estimates Locations

1. **Google Location History (Timeline)**: When enabled, Google can match the photo's timestamp to where your phone was at that minute.
2. **Visual Landmark Recognition**: Computer-vision models recognize famous monuments, beaches, and buildings in the frame.
3. **Shared Album Signals**: If other people added photos from the same event with GPS turned on, Google Photos may suggest that same location for your shots.

> **What happens when you download the file?**  
> When a location is inferred, Google Photos labels it **"Estimated location"**. Downloading or attaching that file does **not** write those estimated coordinates into the binary EXIF header.  
> However, Google also notes the reverse trap: **editing or removing a location inside Google Photos on the web may not strip the original camera-recorded GPS coordinates embedded in the downloaded file**.

To know for sure what sits inside the exact file you plan to send, drop that copy into the **[Metadata Viewer](/en/metadata-viewer/)** first.

---

## How to View Photo Metadata on iPhone (iOS & iPadOS)

Apple builds clean, detailed metadata inspection directly into the native **Photos** app.

### Step-by-Step on iPhone

1. Open the **Photos** app on your iPhone or iPad.
2. Tap the image to open it full screen.
3. Tap the **Info button (i)** on the bottom bar (it displays small sparkles when Visual Look Up recognizes landmarks, pets, or plants), or simply **swipe up** on the photo.
4. The metadata card displays:
   - **Capture date, time, and time zone** recorded when the shutter fired.
   - **Technical filename** (such as `IMG_0412.HEIC` or `IMG_0412.JPG`).
   - **Resolution and file size** (e.g., `24 MP • 5712 × 4284 • 3.8 MB`).
   - **Camera and optical settings**: Device model (e.g., `iPhone 16 Pro`), lens (`Main Camera — 24 mm f/1.78`), shutter speed, ISO, and exposure compensation.
   - **Apple Maps preview**: A pin showing where the photo was captured.

### Apple's Official Privacy Controls

As outlined in the [Apple Personal Safety User Guide](https://support.apple.com/guide/personal-safety/manage-photo-location-metadata-ips0d7a5df82/web), iOS gives you granular control over photo location metadata:

- **Remove location from a single photo**: Open the info panel, tap **Adjust** next to the map, and select **No Location**.
- **Strip location when sharing**: In the Share Sheet, tap **Options** at the top and toggle off **Location** before sending via AirDrop, Messages, or email.
- **Stop recording GPS permanently**: Go to *Settings > Privacy & Security > Location Services > Camera* and choose **Never**.

#### New in iOS 18.2: Per-App Photo Metadata Controls

Starting in **iOS 18.2**, Apple added a persistent, per-app privacy layer so you do not have to remember to toggle the Share Sheet option every time:

1. Open **Settings > Privacy & Security > Photos**.
2. Select a specific app (such as WhatsApp, Instagram, Telegram, or a marketplace app).
3. Under **Private Access**, tap **Options**.
4. Under **Include**, turn off **Location** (and optionally **Captions**).

> **Why this beats the old Share Sheet toggle**: The Share Sheet toggle resets on each share—easy to forget in a hurry. Per-app settings introduced in iOS 18.2 stay disabled for that app automatically whenever you share from Photos.

---

## How to Inspect Photos on Windows (11 & 10)

On Windows, you do not need third-party software to view basic metadata in JPEG, PNG, TIFF, or WebP files.

### 1. File Explorer (Most Complete Built-In View)

1. Locate the image in File Explorer.
2. Right-click the file and choose **Properties** (or press `Alt + Enter`).
3. Switch to the **Details** tab.
4. Scroll through the property groups:
   - **Description**: Title, rating, and tags.
   - **Origin**: Authors and date taken.
   - **Image**: Pixel dimensions, width, height, and bit depth.
   - **Camera**: Camera maker, model, f-stop, exposure time, ISO, focal length, and flash mode.
   - **GPS**: Latitude, longitude (in Degrees, Minutes, Seconds), and altitude.

> **Caveat on Windows' built-in stripper**: At the bottom of the *Details* tab is a link labeled *"Remove Properties and Personal Information"*. While handy for quick JPEG checks, it can leave embedded thumbnails and XMP blocks behind and often fails silently on modern WebP and HEIC files.

### 2. Windows Photos App

1. Double-click the image to open it in **Photos**.
2. Click the **Info (i)** icon on the toolbar or press `Alt + Enter`.
3. A side panel opens with camera details, resolution, a histogram, and a map preview if GPS data is embedded.

---

## How to Inspect Photos on Mac (macOS)

macOS includes one of the strongest built-in metadata viewers via **Preview**.

### 1. In Preview

1. Double-click the image to open it in **Preview**.
2. Press `Command + I` or select **Tools > Show Inspector**.
3. Click the circular **(i)** icon (More Info) inside the floating Inspector window.
4. Switch between tabs:
   - **General**: File size, pixel dimensions, and color profile (sRGB or Display P3).
   - **Exif**: Lens, shutter speed, aperture, ISO, software version, and original capture timestamp.
   - **GPS**: Interactive world map with a pin plus formatted coordinates.
   - **TIFF**: Hardware manufacturer and camera model.

### 2. Directly in Finder

1. Select the image in **Finder** and press Spacebar for Quick Look, or right-click and choose **Get Info** (`Command + I`).
2. Expand **More Info** to see dimensions, camera model, focal length, and color space.

---

## How to Read Metadata Fields: Sample Photo Walkthrough

To see what those technical lines look like in practice, here is an inspection panel from a sample smartphone photo captured at a public landmark—Sugarloaf Mountain in Rio de Janeiro, Brazil:

![Dark-mode metadata inspection diagram of a sample Sugarloaf Mountain photo showing Date & Time, Camera & Lens, GPS Location map, and File properties](/images/blog/exif-metadata-inspection-diagram.jpg)

Here is what the main technical EXIF fields mean:

| Technical EXIF Field | What It Means | Sample Value | Privacy Risk |
| :--- | :--- | :--- | :--- |
| `DateTimeOriginal` | Exact shutter timestamp recorded by the camera | `12 Oct 2023 14:45:30` | **Medium**: Reveals routines and timing |
| `OffsetTimeOriginal` | Local time zone offset when captured | `GMT-3` (`-03:00`) | **Medium**: Hints at country or travel region |
| `Make` & `Model` | Hardware manufacturer and device model | `iPhone 15 Pro` | **Low/Medium**: Identifies device value |
| `LensModel` | Optical lens specification | `24mm f/1.78` | **Technical**: Useful for photographers |
| `GPSLatitude` / `GPSLongitude` | Satellite coordinates | `22° 56' 57.1" S, 43° 09' 51.5" W` | **Critical**: Pinpoints a street or building |
| `GPSAltitude` | Elevation above sea level | `154m` | **High**: Can suggest upper-floor apartments |
| `ExposureTime` / `ISO` | Shutter speed and sensor sensitivity | `1/240s`, `ISO 64` | **Technical**: Lighting clues (indoor vs. outdoor) |
| `SerialNumber` | Factory sensor or camera serial number | `F2L...` (common on DSLRs and some phones) | **High**: Links anonymous photos to one device |

### Decimal Degrees vs. DMS (Degrees, Minutes, Seconds)

Two formats point to the exact same spot on Earth:
- **DMS (Degrees, Minutes, Seconds)**—used by Windows Properties and many cameras:  
  `22° 56' 57.1" S, 43° 09' 51.5" W`
- **Decimal Degrees**—used by Google Maps, Apple Maps, and web tools:  
  `-22.949194, -43.164306`

In decimal notation, **positive** latitude is North of the Equator and **negative** is South; **positive** longitude is East of the Prime Meridian and **negative** is West.

---

## Why Might a Photo Have No GPS or EXIF Data?

When you inspect an image and find empty camera or GPS fields, it is usually for one of five reasons:

### 1. Sent Through Messaging Apps (Standard Mode)
When you send a photo through the standard gallery flow in **WhatsApp** or **Telegram**, the apps re-encode the image to save bandwidth and **strip EXIF and GPS headers**.
- **The critical exception**: Sending the photo as a **"Document"** (or *"Send without compression"* on Telegram) transfers the raw file byte for byte, **keeping all GPS and camera metadata intact**. Read our full breakdown: [Does WhatsApp Remove Photo Location?](/en/blog/whatsapp-telegram-send-as-document-metadata-risk/)

### 2. Uploaded to Social Networks
Platforms like **Instagram, Facebook, X (Twitter), and TikTok** strip EXIF metadata from publicly served copies during upload—though the platform itself may read and store that data internally before serving the public image.

### 3. Camera Location Permission Disabled
If you never allowed the Camera app to access Location Services, your photos will still record timestamps, device model, and optical settings, but **the GPS block stays empty**.

### 4. Screenshots and Web Downloads
Taking a screenshot creates a brand-new image generated by your device's graphics subsystem. It does not inherit the original photo's camera EXIF.

### 5. Previously Cleaned Copy
The image may already have been processed by a tool such as **[Metadata Remover](/en/)**, which removes supported fields. Even then, remember that absence of visible tags in one viewer does not prove complete anonymization across every possible hidden block.

---

## How to Verify a Clean Copy Before Sharing

Before listing an item on Facebook Marketplace, eBay, or Craigslist—or sending family, medical, or legal photos—run a quick two-step verification:

![High-resolution sample photograph of a public monument in London used to demonstrate clean photo verification](/images/blog/foto-exemplo-inspecao-metadados.jpg)

### 3-Step Verification Protocol

1. **Clean the image**: Drop your original photo onto the **[Metadata Remover homepage](/en/)**. Our engine cleans supported metadata locally in your browser and produces a new copy (your original remains untouched).
2. **Inspect the downloaded copy**: Open the **[Metadata Viewer](/en/metadata-viewer/)** and load the *newly downloaded* file—not the original.
3. **Check three key signals**:
   - **GPS Location**: Confirm no coordinates appear and no map option is triggered.
   - **Device & authorship**: Confirm manufacturer, model, author, and serial fields are absent.
   - **Visual integrity**: Check orientation, sharpness, and colors—unlike a screenshot, cleaning keeps your photo's full pixel dimensions (though JPEG, WebP, and AVIF are re-encoded).

---

## Built-In Advantages: Full-Screen Drag & Drop and Flexible Output Formats

Most online metadata tools force you into a tiny upload box and send your private photos to unknown cloud servers. Two design choices set our tool apart:

### 1. Full-Screen Drag & Drop
Drop a photo 1 cm outside a typical upload box and your browser hijacks the tab with a `file://` preview, losing your progress. Here, **the entire viewport is an active drop zone**:
- Drop files on the header, mid-article, margins, or footer.
- An animated overlay confirms the window is ready to receive files.
- Drag a photo straight onto this article to open the tool locally with that file queued.

### 2. Choose Your Output Format Locally (Default, JPG, PNG, WebP, AVIF, or All Formats ZIP)
- **Default output (by file type)**: JPEG, WebP, and AVIF are re-encoded (possible quality loss). PNG normally preserves compressed `IDAT` image data. HEIC converts to JPEG; GIF, BMP, and TIFF convert to single-frame/page PNG. Review full **[format coverage, tests, and limitations](/en/verification/)**.
- **JPG (`.jpg`)**: Universal compatibility for portals, email, and social uploads.
- **PNG (`.png`)**: Lossless compression ideal for screenshots, graphics, and text-heavy images.
- **WebP (`.webp`)**: Smaller web-ready files with strong visual fidelity.
- **AVIF (`.avif`)**: Next-generation compression efficiency with HDR/10-bit capability (falls back to WebP when unsupported).
- **All formats (`.zip`)**: Exports a single ZIP bundle containing cleaned copies across formats simultaneously.

> **Zero file uploads for processing**: All binary stripping, format conversion, and ZIP generation execute locally in your browser via JavaScript, WebAssembly, and Canvas. File contents never leave your device for remote processing.

---

## Next Steps & Related Reading

Understanding photo metadata puts you back in control of your digital footprint. Explore these companion guides:

- **[What Is EXIF Data? The Complete Guide to Hidden Photo Metadata](/en/blog/what-is-exif-metadata-complete-guide/)**: Learn what embedded thumbnails, serial numbers, and GPS altitude reveal.
- **[How to Batch Remove Metadata From Multiple Photos](/en/blog/batch-remove-photo-metadata/)**: Clean multiple images at once, download one ZIP, and verify every copy.
- **[Does WhatsApp Remove Photo Location?](/en/blog/whatsapp-telegram-send-as-document-metadata-risk/)**: Why sending photos as a "Document" exposes exact GPS coordinates.
- **[PDF Metadata Risks: Legal Liability, GDPR, and How to Clean a Copy](/en/blog/pdf-metadata-risks-and-how-to-remove/)**: How documents leak authors, timestamps, and network paths.

Ready to check a file? Open the **[Metadata Viewer](/en/metadata-viewer/)** or head to the **[Metadata Remover](/en/)** to clean a copy right now.
