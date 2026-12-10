import com.ev.chartwise.Store;
import java.io.*;
import java.nio.file.*;

public class StoreTest {
    static int n = 0, fails = 0;
    static void ok(boolean c, String m) { n++; if (!c) { fails++; System.out.println("  x " + m); } }
    public static void main(String[] a) throws Exception {
        File root = Files.createTempDirectory("cw").toFile(), files = new File(root, "files"), cache = new File(root, "cache");
        files.mkdirs(); cache.mkdirs();
        Store s = new Store(files, cache);
        ok(s.readState() == null, "no state at first");
        s.writeState("{\"v\":1}");
        ok("{\"v\":1}".equals(s.readState()), "state round trip");
        s.writeState("{\"v\":2}");
        ok("{\"v\":2}".equals(s.readState()), "state replaced");
        ok(new File(files, "state.bak.json").exists(), "previous state kept as backup");
        new File(files, "state.json").delete();
        ok("{\"v\":1}".equals(s.readState()), "falls back to the backup if the main file is gone");
        try { s.writeState(""); ok(false, "empty state refused"); } catch (IOException e) { ok(true, ""); }
        s.saveImage("abc123xyz", new byte[]{1, 2, 3});
        ok(s.image("abc123xyz").length() == 3, "image saved");
        ok(s.image("../etc") == null && s.image("ABC") == null, "image ids are checked");
        ok(s.deleteImage("abc123xyz") && !s.image("abc123xyz").exists(), "image deleted");
        File f = s.newImport("pdf");
        try (OutputStream o = new FileOutputStream(f)) { o.write(7); }
        ok(s.imported(f.getName()) != null, "imported file served by name");
        ok(s.imported("../files/state.json") == null && s.imported(".hidden") == null, "import names are checked");
        s.keepPdf(f.getName(), "pdf123abc");
        ok(s.pdf("pdf123abc").length() == 1, "staged PDF kept with the project");
        ok(s.pdf("../x") == null, "pdf ids are checked");
        try { s.keepPdf("missing.pdf", "pdf123abd"); ok(false, "missing import refused"); } catch (IOException e) { ok(true, ""); }
        f.setLastModified(System.currentTimeMillis() - 48L * 3600 * 1000);
        s.cleanImports(System.currentTimeMillis());
        ok(!f.exists(), "old imports cleaned");
        ok(s.pdf("pdf123abc").exists(), "kept PDF survives the import clean-up");
        ok(s.deletePdf("pdf123abc") && !s.pdf("pdf123abc").exists(), "pdf deleted");
        ok(Store_ext("application/pdf", "Kitten Catch.PDF").equals("pdf") && Store_ext("image/jpeg", null).equals("jpg") && Store_ext(null, "x").equals("bin"), "extensions");
        System.out.println("Store: " + (n - fails) + "/" + n + " passed");
        if (fails > 0) System.exit(1);
    }
    static String Store_ext(String m, String nme) throws Exception {
        java.lang.reflect.Method mt = Store.class.getDeclaredMethod("extFor", String.class, String.class);
        mt.setAccessible(true);
        return (String) mt.invoke(null, m, nme);
    }
}
