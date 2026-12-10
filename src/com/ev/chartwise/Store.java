package com.ev.chartwise;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;

/** Files on disk: the app's data (one JSON file, written atomically with the previous copy kept),
 *  chart pictures, and imported files waiting to be read. No Android imports, so it is JVM-testable. */
public class Store {
    static final Pattern ID = Pattern.compile("[a-z0-9]{4,40}");
    static final Pattern NAME = Pattern.compile("[A-Za-z0-9._-]{1,80}");
    final File dir, imgDir, pdfDir, importDir;

    public Store(File filesDir, File cacheDir) {
        dir = filesDir;
        imgDir = new File(filesDir, "img");
        importDir = new File(cacheDir, "import");
        pdfDir = new File(filesDir, "pdf");
        imgDir.mkdirs();
        pdfDir.mkdirs();
        importDir.mkdirs();
    }

    public String readState() throws IOException {
        File f = new File(dir, "state.json");
        if (!f.exists()) {
            File bak = new File(dir, "state.bak.json");
            if (!bak.exists()) return null;
            f = bak;
        }
        return new String(readAll(new FileInputStream(f)), StandardCharsets.UTF_8);
    }

    public synchronized void writeState(String json) throws IOException {
        if (json == null || json.length() < 2) throw new IOException("empty state");
        File f = new File(dir, "state.json"), tmp = new File(dir, "state.tmp"), bak = new File(dir, "state.bak.json");
        try (OutputStream o = new FileOutputStream(tmp)) { o.write(json.getBytes(StandardCharsets.UTF_8)); o.flush(); if (o instanceof FileOutputStream) ((FileOutputStream) o).getFD().sync(); }
        if (f.exists()) { bak.delete(); if (!f.renameTo(bak)) copy(f, bak); }
        if (!tmp.renameTo(f)) { copy(tmp, f); tmp.delete(); }
    }

    public File image(String id) {
        if (id == null || !ID.matcher(id).matches()) return null;
        return new File(imgDir, id + ".png");
    }

    public void saveImage(String id, byte[] data) throws IOException {
        File f = image(id);
        if (f == null) throw new IOException("bad image id");
        File tmp = new File(imgDir, id + ".tmp");
        try (OutputStream o = new FileOutputStream(tmp)) { o.write(data); }
        if (!tmp.renameTo(f)) { copy(tmp, f); tmp.delete(); }
    }

    /** a project's pattern PDF, kept for good (imports are only staged for a day) */
    public File pdf(String id) {
        if (id == null || !ID.matcher(id).matches()) return null;
        return new File(pdfDir, id + ".pdf");
    }

    /** copies a staged import into the PDF folder under the given id */
    public void keepPdf(String importName, String id) throws IOException {
        File src = imported(importName), dst = pdf(id);
        if (src == null) throw new IOException("the picked file is no longer available");
        if (dst == null) throw new IOException("bad pdf id");
        File tmp = new File(pdfDir, id + ".tmp");
        copy(src, tmp);
        if (!tmp.renameTo(dst)) { copy(tmp, dst); tmp.delete(); }
    }

    public boolean deletePdf(String id) { File f = pdf(id); return f != null && f.delete(); }

    public boolean deleteImage(String id) { File f = image(id); return f != null && f.delete(); }

    /** a file in the import folder, by its served name */
    public File imported(String name) {
        if (name == null || !NAME.matcher(name).matches() || name.startsWith(".")) return null;
        File f = new File(importDir, name);
        return f.exists() ? f : null;
    }

    public File newImport(String ext) {
        String e = ext == null ? "bin" : ext.toLowerCase().replaceAll("[^a-z0-9]", "");
        if (e.isEmpty() || e.length() > 5) e = "bin";
        return new File(importDir, "f" + Long.toString(System.nanoTime(), 36) + "." + e);
    }

    /** imported files are only needed while importing: clear ones older than a day */
    public void cleanImports(long now) {
        File[] fs = importDir.listFiles();
        if (fs == null) return;
        for (File f : fs) if (now - f.lastModified() > 24L * 3600 * 1000) f.delete();
    }

    static String extFor(String mime, String name) {
        if (name != null) {
            int d = name.lastIndexOf('.');
            if (d > 0 && d < name.length() - 1) {
                String e = name.substring(d + 1).toLowerCase();
                if (e.matches("pdf|png|jpe?g|webp|gif|bmp|heic|heif|json")) return e;
            }
        }
        if (mime == null) return "bin";
        if (mime.contains("pdf")) return "pdf";
        if (mime.contains("png")) return "png";
        if (mime.contains("jpeg") || mime.contains("jpg")) return "jpg";
        if (mime.contains("webp")) return "webp";
        if (mime.contains("gif")) return "gif";
        if (mime.contains("heic") || mime.contains("heif")) return "heic";
        if (mime.contains("json")) return "json";
        return "bin";
    }

    static void copy(File a, File b) throws IOException {
        try (InputStream i = new FileInputStream(a); OutputStream o = new FileOutputStream(b)) { pipe(i, o); }
    }

    static long pipe(InputStream in, OutputStream out) throws IOException {
        byte[] b = new byte[65536]; int r; long n = 0;
        while ((r = in.read(b)) > 0) { out.write(b, 0, r); n += r; }
        return n;
    }

    static byte[] readAll(InputStream in) throws IOException {
        try (InputStream i = in) { ByteArrayOutputStream o = new ByteArrayOutputStream(); pipe(i, o); return o.toByteArray(); }
    }
}
