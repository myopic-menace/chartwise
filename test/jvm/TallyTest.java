import com.ev.chartwise.Tally;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

/** The pull-down counter's own counting against model.js (see test/pull-vectors.js), and how clippings are fitted. */
public class TallyTest {
    static int[] ints(String s) { String[] p = s.split(","); int[] r = new int[p.length]; for (int i = 0; i < r.length; i++) r[i] = Integer.parseInt(p[i]); return r; }
    static String join(int[] a) { StringBuilder b = new StringBuilder(); for (int x : a) b.append(b.length() > 0 ? "," : "").append(x); return b.toString(); }
    static int n = 0, fails = 0;
    static void ok(boolean c, String m) { n++; if (!c && fails++ < 10) System.out.println("  x " + m); }
    public static void main(String[] a) throws Exception {
        Tally t = null; String at = "";
        for (String l : Files.readAllLines(Paths.get(a[0]), StandardCharsets.UTF_8)) {
            String[] f = l.split("\t", -1); int o = 1;
            if (f[0].equals("C")) {
                t = new Tally(); at = l; o = 6;
                t.rows = f[1].equals("1"); t.names = f[2].split("\\|"); t.size = ints(f[3]); t.done = ints(f[6]);
                int[] w = ints(f[4]); t.with = new boolean[w.length]; for (int i = 0; i < w.length; i++) t.with[i] = w[i] == 1;
                String[] lb = f[5].split("\\|", -1); t.labels = Arrays.copyOf(lb, lb.length - 1);
            } else if (f[0].equals("U")) t.inc(); else t.dec();
            ok(join(t.done).equals(f[o]) && t.line().equals(f[o + 1]) && t.label().equals(f[o + 2]), at + "\n    wanted " + l + "\n    got " + join(t.done) + " " + t.line() + " " + t.label());
        }
        ok(n > 20000, "vectors were read");
        ok(Arrays.equals(Tally.fit(1000, 200, 800, 300), new int[]{800, 160, 200}), "a wide clipping fills the width");
        ok(Arrays.equals(Tally.fit(1000, 500, 800, 300), new int[]{600, 300, 500}), "a taller one is shown smaller");
        ok(Arrays.equals(Tally.fit(1000, 2000, 800, 300), new int[]{480, 300, 625}), "a very tall one loses its lower end");
        System.out.println("Tally: " + (n - fails) + "/" + n + " passed");
        if (fails > 0) System.exit(1);
    }
}
