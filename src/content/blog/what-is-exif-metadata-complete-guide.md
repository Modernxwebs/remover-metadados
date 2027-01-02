---
title: "What Is EXIF Data? The Complete Guide to Hidden Photo Metadata"
seoTitle: "What Is EXIF Data? Hidden Photo Metadata & GPS Explained"
description: "Learn what EXIF data is, what sensitive details your phone secretly embeds in photos (GPS, device model, serial number), and how to remove it safely in your browser."
pubDate: 2026-11-15
author: "Modern X Webs"
authorRole: "Project team"
category: "Photos & Images"
categorySlug: "photos-images"
tags: ["EXIF", "Privacy", "GPS", "Photography", "Digital Security", "Mobile"]
lang: "en"
readTime: "8 min read"
featured: false
draft: false
coverIcon: "camera"
coverImage: "/images/blog/guia-metadados-exif-gps.jpg"
coverAlt: "Illustration of a camera lens and smartphone showing EXIF photo metadata with a privacy shield"
translationId: "o-que-sao-metadados-exif-guia-completo"
relatedPosts: ["how-to-view-photo-metadata", "batch-remove-photo-metadata"]
faq:
  heading: "EXIF metadata FAQs"
  items:
    - question: "Which image formats store EXIF data?"
      answer: "EXIF metadata is widely supported in JPEG, TIFF, HEIC/HEIF (default on iPhones), WebP, PNG (via the eXIf chunk), and RAW/DNG camera files."
    - question: "Can someone trace my home address from a single photo?"
      answer: "If camera location services were enabled and the file was shared without stripping metadata (for example via email, cloud links, or WhatsApp 'Document' mode), GPS latitude and longitude can pinpoint a home or building within meters."
    - question: "Does cropping or blurring a face always hide it in a photo's metadata?"
      answer: "Not always. Some cameras and basic editors keep an embedded low-resolution EXIF thumbnail of the original uncropped frame. Always strip metadata after editing or cropping."
    - question: "Does removing EXIF data ruin photo quality?"
      answer: "It depends on the format. In PNG, metadata chunks can be removed while keeping compressed image data intact. In lossy formats like JPEG, WebP, and AVIF, re-encoding keeps the resolution the same but can slightly alter pixel values and file size."
---

When you take a photo with your smartphone (iPhone or Android) or digital camera, the saved file holds far more than the colors and shapes you see on screen. Silently, in the background, a rich layer of technical, temporal, and geographic data is written directly into the file. That international standard is called **EXIF (*Exchangeable Image File Format*)**.

For photographers, EXIF data is genuinely useful for cataloging lenses, shutter speeds, and ISO settings. For everyday users, journalists, activists, sellers, and anyone who values personal safety, however, EXIF is **one of the most common sources of accidental privacy leaks online**.

In this guide, you will learn exactly what your camera records on every shot, why exposing those fields matters in real life, and how to strip EXIF and GPS metadata safely without uploading private photos to a cloud server.

---

## What Is EXIF Data and Where Does It Live?

Created in 1995 by JEIDA (*Japan Electronic Industry Development Association*), the EXIF specification is supported across modern image formats: **JPEG, PNG, WebP, TIFF, HEIC (iPhone's default photo format), and RAW/DNG camera files**.

Every time a camera sensor captures light, the operating system builds two parts inside the file:

1. **Visual image data (pixels)**: The compressed picture you see on screen.
2. **Metadata header**: Structured binary tables holding dozens—sometimes hundreds—of contextual fields describing *how, when, and where* the shot happened.

Because those tags live inside the file itself, they travel wherever the raw file goes: email attachments, cloud drives, USB sticks, forums, or messaging apps when sent in original quality.

---

## What Hidden Information Is Stored Inside Your Photo?

A single smartphone shutter press can embed over 100 technical parameters. The highest-impact fields fall into four groups:

### 1. Exact Geolocation (Satellite GPS Coordinates)
This is the most critical privacy risk:
- **Decimal latitude and longitude**: Precise enough to pinpoint a house, apartment building, parking garage, or restaurant table.
- **Altitude**: Elevation above sea level, which can hint at an upper floor in a multi-story building.
- **GPS Timestamp**: Universal atomic time synced directly from satellites, independent of your phone's manual clock.
- **Compass Direction (`GPSImgDirection`)**: Records which cardinal direction (North, South, East, West) the lens was pointing.

### 2. Unique Device & Hardware Identifiers
- **Make and Model**: e.g., `Apple iPhone 16 Pro Max`, `Samsung Galaxy S25 Ultra`, or `Google Pixel 9 Pro`.
- **Camera or Sensor Serial Number**: Common on DSLRs, mirrorless cameras, and some phones. Serial numbers allow investigators or stalkers to link separate "anonymous" uploads back to the exact same camera body.
- **Operating System / Firmware Version**: e.g., `iOS 18.3.2` or a specific Android build string.

### 3. Technical Exposure Settings
- Shutter speed (e.g., `1/500s`), aperture (`f/1.8`), and sensor sensitivity (`ISO 100`).
- Actual focal length and 35mm equivalent focal length.
- Metering mode, color space profile, and whether the flash fired.

### 4. Hidden Embedded Thumbnail
Many cameras and phones save a low-resolution preview thumbnail *inside* the EXIF header. If you crop a photo or cover a face, license plate, or document number in a basic editor, **an un-updated embedded EXIF thumbnail can still preserve the original uncropped frame**, exposing details you thought you removed.

---

## Real-World Risks of Sharing Uncleaned Photos

Metadata leaks are not merely theoretical. EXIF extraction is routinely used in open-source intelligence (OSINT), law enforcement, corporate espionage, and social engineering.

### Selling on Marketplaces (Facebook Marketplace, Craigslist, eBay, Vinted)
Suppose you photograph a laptop, watch, bicycle, or car in your home garage to list it online. If you send the original file directly to a prospective buyer via email or messaging "Document" mode, they can pull the exact coordinates showing where that valuable item is stored.

### Stalking & Doxxing
Analyzing just 5 to 10 uncleaned photos posted over several weeks lets a bad actor map:
- Where someone lives (morning and evening timestamps clustering around the same coordinates).
- Where children go to school or sports practice.
- Commuting patterns and times when a home is empty.

### Risks for Survivors of Domestic Abuse
For someone who relocated to escape an abusive partner or stalker, a single well-meaning photo snapped in a new apartment and forwarded as an original file can expose the new address through embedded GPS tags.

---

## How to View EXIF Data on Your Own Device

You can inspect a photo's metadata right now without installing anything:

- **Windows**: Right-click the image > **Properties** > **Details** tab. Scroll to *Camera* and *GPS*.
- **Mac (macOS)**: Open the image in **Preview** > press `Command + I` > click the `(i)` tab > check **Exif** and **GPS**.
- **iPhone / iPad**: Open the photo in **Photos** and swipe up (or tap `i`). An Apple Maps thumbnail appears if GPS is stored.
- **Android**: Open **Google Photos**, tap the photo, and swipe up to inspect camera fields and any map preview. *(Watch out for "Estimated location"—see the Android caveat below.)*

For full screenshots, decimal vs. DMS coordinate explanations, and platform nuances, read **[How to View Photo Metadata on iPhone, Android, Windows & Mac](/en/blog/how-to-view-photo-metadata/)**.

---

## Common Myth: Does Taking a Screenshot Remove Metadata?

Many people screenshot a photo before sending it to "wipe the metadata." While a screenshot does drop the original photo's GPS tags, it brings serious drawbacks:

1. **Severe resolution loss**: The image is capped at your phone or monitor's screen dimensions.
2. **Extra compression**: Colors and sharp edges degrade from double compression.
3. **New metadata is created**: The screenshot carries new timestamps, screen dimensions, and device-generated properties.
4. **Slow for groups of photos**: Manually screenshotting dozens of images is impractical.

---

## The Right Way to Remove EXIF Metadata Privately

The cleanest, safest workflow is our **[Online Metadata Remover](/en/)**.

Unlike server-based websites that require uploading private photos to an unknown cloud server—creating unnecessary copies of sensitive images—our tool runs **100% client-side in your browser**:

- **On-device processing**: Stripping supported binary headers (EXIF, GPS, IPTC, XMP) happens in your browser's local memory.
- **Zero file uploads for processing**: Your photos never travel to a remote server to be cleaned.
- **Full-screen drag & drop**: Drop images anywhere on the window instead of aiming at a tiny upload box.
- **Flexible output formats**: Keep default output by file type, or convert locally to JPG, PNG, WebP, AVIF, or an all-formats ZIP.
- **Batch cleanup with ZIP download**: Drop 10, 20, or more photos together, process them locally, and download a single ZIP archive. (Read our step-by-step **[Batch Photo Metadata Removal Guide](/en/blog/batch-remove-photo-metadata/)**.)

Open the **[Metadata Remover](/en/)** to clean your photos, inspect the resulting copies in the **[Metadata Viewer](/en/metadata-viewer/)**, and check our **[verification report and format limitations](/en/verification/)** before sharing sensitive files.

### Going Beyond Photos: PDFs and Videos

- **PDFs & documents**: Documents leak author profiles, software versions, timestamps, and local file paths—read **[PDF Metadata Risks: Legal Liability, GDPR, and How to Clean a Copy](/en/blog/pdf-metadata-risks-and-how-to-remove/)**.
- **Videos**: MP4, MOV, and M4V files store metadata in container boxes (`udta`, `meta`, XMP `uuid`, and header timestamps) rather than standard JPEG EXIF tags. You can clean supported boxes locally in the main tool—check **[Remove Video Metadata Before Posting Clips](/en/blog/remove-video-metadata-gta-6-clips/)** and our **[format verification page](/en/verification/)** for what is currently stripped and verified.
