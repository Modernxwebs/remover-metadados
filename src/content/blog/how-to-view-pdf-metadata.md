---
title: "How to View PDF Metadata and Check the Author and Creation Date"
seoTitle: "How to View PDF Metadata and Check the Creation Date"
description: "Learn how to check a PDF’s author, creation date, and other document properties in Adobe Acrobat. Download a sample PDF to follow along."
pubDate: 2026-12-12
author: "Modern X Webs"
authorRole: "Project team"
category: "Documents & PDF"
categorySlug: "documents-pdf"
tags: ["PDF metadata", "PDF author", "PDF creation date", "Adobe Acrobat"]
lang: "en"
readTime: "2 min read"
coverImage: "/images/blog/ver-metadados-pdf-capa.webp"
coverWidth: 1440
coverHeight: 810
coverAlt: "Illustration of a PDF beside a properties card with author and date icons."
translationId: "como-ver-metadados-de-um-pdf"
relatedPosts: ["pdf-metadata-risks-and-how-to-remove", "what-is-exif-metadata-complete-guide"]
faq:
  heading: "PDF metadata FAQs"
  items:
    - question: "Why is the PDF Author field blank?"
      answer: "The app may have left it blank, or someone may have removed it. If the field is empty, look for a name in the document itself or ask the sender to confirm."
    - question: "Why is the Windows file creation date different from the PDF creation date?"
      answer: "Windows shows the date the system recorded for that copy of the file. Acrobat shows the date embedded in the PDF. A recent download can contain a much older PDF creation date."
    - question: "Can the modification date tell me if a PDF was edited?"
      answer: "It shows the modification date recorded in the file. That field can be updated, edited, or removed, so treat it as a clue. To check for changes to the content, compare the PDF with a trusted earlier copy."
    - question: "Can I view PDF metadata without uploading the file to a website?"
      answer: "Yes. Open the PDF in the desktop version of Acrobat and view Document properties. You can check those properties locally."
---

To **view PDF metadata**, open the file in Adobe Acrobat on your computer and select **Document properties → Description**. This tab shows the author and dates stored in the PDF when those fields are present.

## How to check a PDF’s author and creation date in Acrobat

<ol style="list-style-type:decimal;">
  <li>Open the PDF in Adobe Acrobat.</li>
  <li>On Windows, choose <strong>Menu → Document properties</strong>. On Mac, choose <strong>File → Document properties</strong>.</li>
  <li>Open the <strong>Description</strong> tab and look for <strong>Author</strong>, <strong>Created</strong>, and <strong>Modified</strong>.</li>
</ol>

If your version has an **Additional metadata** button, use it to see other available fields. [Adobe’s step-by-step instructions](https://helpx.adobe.com/acrobat/desktop/edit-documents/edit-pdf-properties/view-metadata.html).

## What the three PDF metadata fields tell you

<ul style="list-style-type:disc;">
  <li><strong>Author</strong> is the name saved in the file properties. It may come from the profile used to export the PDF and differ from the byline inside the document.</li>
  <li><strong>Created</strong> is the recorded creation date of the PDF. If someone wrote the document on Monday and exported it on Friday, the field may show Friday.</li>
  <li><strong>Modified</strong> is the last modification date recorded in the metadata. Saving or exporting a new copy can change it.</li>
</ul>

## Try it with a sample PDF

<a href="/sample-doc.pdf" download>Download the sample PDF</a> and open the **Description** tab. The embedded author is **Synthetic Example Author**. Both dates are recorded as **January 1, 2026, at 12:00 UTC**. The time you see may vary with the time zone your reader uses.

<img src="/images/blog/pdf-metadata-example-en.webp" alt="Sample PDF properties showing Synthetic Example Author and creation and modification dates of January 1, 2026, at 12:00 UTC." width="720" height="408" loading="lazy" decoding="async" style="display:block;max-width:100%;height:auto;margin-bottom:1.25rem;border-radius:8px;" />

For a quick **author** check, open the [metadata viewer](/en/metadata-viewer/) and select the PDF in your browser. If you want to clear a field before sharing the file, use the [metadata remover](/en/) on a copy and reopen it to check the result.
