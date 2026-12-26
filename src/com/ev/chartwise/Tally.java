package com.ev.chartwise;

/** Counting one row counter without the page, for the counter in the pull-down screen. It mirrors counterInc, counterDec
 *  and counterView in model.js (test/pull-vectors.js checks that the two always agree) and is only used to know what to
 *  show: the page applies the same presses to the real counter. No Android imports, so it is JVM-testable. */
public class Tally {
    /** true: rows side by side, each with its own marks; false: levels, innermost first */
    public boolean rows;
    public String[] names;
    public int[] size, done;
    /** rows only: repeats together with the row before it */
    public boolean[] with;
    /** what to do: one for each row, or for levels one for each row of the innermost level */
    public String[] labels;

    private boolean full(int i) { return size[i] > 0 && done[i] >= size[i]; }

    public boolean complete() {
        if (!rows) return full(size.length - 1);
        for (int i = 0; i < size.length; i++) if (!full(i)) return false;
        return true;
    }

    private boolean empty() {
        for (int d : done) if (d > 0) return false;
        return true;
    }

    private int blockEnd(int start) {
        int e = start + 1;
        while (e < size.length && with[e]) e++;
        return e;
    }

    /** the row to knit next: in the first group with something left, the row that is furthest behind */
    int nextRow() {
        for (int s = 0; s < size.length; s = blockEnd(s)) {
            int best = -1;
            for (int i = s; i < blockEnd(s); i++) if (!full(i) && (best < 0 || done[i] < done[best])) best = i;
            if (best >= 0) return best;
        }
        return -1;
    }

    /** the row marked last when the marks were made in order */
    private int lastRow() {
        int found = -1;
        for (int s = 0; s < size.length; s = blockEnd(s)) {
            int best = -1;
            for (int i = s; i < blockEnd(s); i++) if (done[i] > 0 && (best < 0 || done[i] >= done[best])) best = i;
            if (best >= 0) found = best;
        }
        return found;
    }

    /** one row more; false when the counter is already finished */
    public boolean inc() {
        if (complete()) return false;
        if (rows) { done[nextRow()]++; return true; }
        for (int i = 0; i < size.length; i++) {
            done[i]++;
            if (i == size.length - 1 || size[i] == 0 || done[i] < size[i]) break;
            done[i] = 0;
        }
        return true;
    }

    /** one row back; false when nothing is counted */
    public boolean dec() {
        if (empty()) return false;
        if (rows) { done[lastRow()]--; return true; }
        for (int i = 0; i < size.length; i++) {
            if (done[i] == 0) continue;
            done[i]--;
            for (int j = 0; j < i; j++) done[j] = Math.max(0, (size[j] > 0 ? size[j] : 1) - 1);
            return true;
        }
        return false;
    }

    /** where you are: "Row 3, 4 of 5", "Row 2 of 4, Repeat 3 of 6" or "12 of 40 rows" */
    public String line() {
        if (complete()) return "Finished";
        if (rows) {
            int i = nextRow(), n = done[i] + 1;
            return size[i] == 1 ? names[i] : names[i] + (size[i] > 0 ? ", " + n + " of " + size[i] : ", time " + n);
        }
        if (size.length == 1) {
            String of = size[0] > 0 ? " of " + size[0] : "";
            if (!"Row".equals(names[0])) return names[0] + " " + done[0] + of;
            return done[0] + of + ((size[0] > 0 ? size[0] : done[0]) == 1 ? " row" : " rows");
        }
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < size.length; i++) {
            boolean open = i == size.length - 1 && size[i] == 0;
            int at = open ? done[i] : size[i] > 0 ? Math.min(done[i] + 1, size[i]) : done[i] + 1;
            b.append(i > 0 ? ", " : "").append(names[i]).append(' ').append(at);
            if (size[i] > 0) b.append(" of ").append(size[i]);
        }
        return b.toString();
    }

    /** what to do on the row you're on, or "" */
    public String label() {
        if (complete()) return "";
        int i = rows ? nextRow() : done[0];
        return labels != null && i < labels.length && labels[i] != null ? labels[i] : "";
    }

    /** How a clipping of w × h fits a box: {width it is drawn at, height it is drawn at, rows of the picture used}.
     *  It shows whole while that keeps it at least six tenths as wide as the box; a taller one keeps that width and
     *  loses its lower end, so the words stay readable. */
    public static int[] fit(int w, int h, int boxW, int boxH) {
        double s = Math.min((double) boxW / w, (double) boxH / h), least = .6 * boxW / w;
        if (s >= least) return new int[]{Math.max(1, (int) Math.round(w * s)), Math.max(1, (int) Math.round(h * s)), h};
        return new int[]{(int) Math.round(w * least), boxH, Math.max(1, (int) Math.min(h, Math.round(boxH / least)))};
    }
}
