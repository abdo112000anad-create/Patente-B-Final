package it.patenteb.sideload.v29;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.text.Html;
import android.text.TextUtils;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.net.ssl.HttpsURLConnection;

/** Android-only speech-to-text and strictly allowlisted ACI article retrieval. */
@CapacitorPlugin(
    name = "LegalAssistantIO",
    permissions = {@Permission(alias = "microphone", strings = {Manifest.permission.RECORD_AUDIO})}
)
public class LegalAssistantIOPlugin extends Plugin {
    private static final int MAX_ARTICLES = 3;
    private static final int MAX_HTML_BYTES = 900_000;
    private static final int MAX_RETURNED_TEXT_CHARS = 20_000;
    private static final Pattern ARTICLE_NUMBER = Pattern.compile("^\\d{1,3}(?:-bis)?$", Pattern.CASE_INSENSITIVE);
    private static final Pattern ARTICLE_TAG = Pattern.compile("<p\\b([^>]*)>(.*?)</p>", Pattern.CASE_INSENSITIVE | Pattern.DOTALL);
    private static final Pattern CLASS_ATTR = Pattern.compile("\\bclass\\s*=\\s*\"([^\"]*)\"", Pattern.CASE_INSENSITIVE);
    private static final Pattern ID_ATTR = Pattern.compile("\\bid\\s*=\\s*\"([^\"]*)\"", Pattern.CASE_INSENSITIVE);
    private static final Pattern UPDATE_META = Pattern.compile("<meta\\s+property=\"article:modified_time\"\\s+content=\"([^\"]+)\"", Pattern.CASE_INSENSITIVE);
    private static final Pattern VISIBLE_UPDATE = Pattern.compile("Pagina aggiornata il\\s*([^<]+)", Pattern.CASE_INSENSITIVE);
    private final ExecutorService sourceExecutor = Executors.newFixedThreadPool(2);
    private final Map<String, RetrievalTask> retrievals = new ConcurrentHashMap<>();

    @PluginMethod
    public void dictate(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing() || !SpeechRecognizer.isRecognitionAvailable(getContext())) {
            call.resolve(dictationResult("unavailable", ""));
            return;
        }
        requestPermissionForAlias("microphone", call, "onDictationPermissionResult");
    }

    @PermissionCallback
    private void onDictationPermissionResult(PluginCall call) {
        if (call == null) return;
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            call.resolve(dictationResult("permission-denied", ""));
            return;
        }
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            call.resolve(dictationResult("unavailable", ""));
            return;
        }
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false);
        intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "تكلم بالعربية أو الإيطالية · Parla in arabo o in italiano");
        try {
            if (intent.resolveActivity(getContext().getPackageManager()) == null) {
                call.resolve(dictationResult("unavailable", ""));
                return;
            }
            startActivityForResult(call, intent, "onDictationActivityResult");
        } catch (ActivityNotFoundException | SecurityException error) {
            call.resolve(dictationResult("unavailable", ""));
        }
    }

    @ActivityCallback
    private void onDictationActivityResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result == null || result.getResultCode() == Activity.RESULT_CANCELED) {
            call.resolve(dictationResult("cancelled", ""));
            return;
        }
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.resolve(dictationResult("error", ""));
            return;
        }
        ArrayList<String> alternatives = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
        String text = alternatives == null || alternatives.isEmpty() ? "" : alternatives.get(0).trim();
        if (text.isEmpty()) {
            call.resolve(dictationResult("error", ""));
            return;
        }
        if (text.length() > 2_000) text = text.substring(0, 2_000);
        call.resolve(dictationResult("recognized", text));
    }

    @PluginMethod
    public void getOfficialArticles(PluginCall call) {
        String requestId = call.getString("requestId", "");
        JSArray requested = call.getArray("articleNumbers");
        if (requestId == null || !requestId.matches("[A-Za-z0-9_-]{1,80}") || requested == null) {
            call.reject("invalid-official-source-request");
            return;
        }
        LinkedHashSet<String> articleNumbers = new LinkedHashSet<>();
        for (int index = 0; index < requested.length() && articleNumbers.size() < MAX_ARTICLES; index++) {
            String value = requested.optString(index, "").trim().toLowerCase(Locale.ROOT);
            if (ARTICLE_NUMBER.matcher(value).matches()) articleNumbers.add(value);
        }
        RetrievalTask task = new RetrievalTask(requestId, call, new ArrayList<>(articleNumbers));
        RetrievalTask previous = retrievals.putIfAbsent(requestId, task);
        if (previous != null) {
            call.reject("duplicate-official-source-request");
            return;
        }
        task.future = sourceExecutor.submit(() -> retrieveArticles(task));
    }

    @PluginMethod
    public void cancelOfficialArticles(PluginCall call) {
        String requestId = call.getString("requestId", "");
        RetrievalTask task = requestId == null ? null : retrievals.remove(requestId);
        if (task != null) task.cancel();
        JSObject result = new JSObject();
        result.put("cancelled", task != null);
        call.resolve(result);
    }

    private void retrieveArticles(RetrievalTask task) {
        JSArray articles = new JSArray();
        try {
            for (String number : task.articleNumbers) {
                if (task.cancelled.get() || Thread.currentThread().isInterrupted()) break;
                JSObject article = fetchArticle(number, task);
                if (article != null && !task.cancelled.get()) articles.put(article);
            }
            if (task.cancelled.get()) return;
            JSObject response = new JSObject();
            response.put("articles", articles);
            response.put("cancelled", false);
            task.resolve(response);
        } catch (Exception error) {
            if (!task.cancelled.get()) {
                JSObject response = new JSObject();
                response.put("articles", articles);
                response.put("cancelled", false);
                task.resolve(response);
            }
        } finally {
            retrievals.remove(task.requestId, task);
        }
    }

    private JSObject fetchArticle(String number, RetrievalTask task) throws Exception {
        if (!ARTICLE_NUMBER.matcher(number).matches()) return null;
        String path = "/codice-della-strada/art-" + number + "/";
        URL url = new URL("https://aci.gov.it" + path);
        if (!"https".equalsIgnoreCase(url.getProtocol()) || !"aci.gov.it".equalsIgnoreCase(url.getHost())) return null;
        HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
        task.connection = connection;
        connection.setRequestMethod("GET");
        connection.setConnectTimeout(8_000);
        connection.setReadTimeout(8_000);
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        connection.setRequestProperty("Accept", "text/html");
        connection.setRequestProperty("User-Agent", "PatenteB-LegalAssistant/83");
        try {
            int status = connection.getResponseCode();
            if (task.cancelled.get() || status != HttpsURLConnection.HTTP_OK) return null;
            String contentType = connection.getContentType();
            if (contentType == null || !contentType.toLowerCase(Locale.ROOT).startsWith("text/html")) return null;
            int declaredLength = connection.getContentLength();
            if (declaredLength > MAX_HTML_BYTES) return null;
            byte[] bytes;
            try (InputStream input = connection.getInputStream(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8_192];
                int total = 0;
                int count;
                while ((count = input.read(buffer)) != -1) {
                    if (task.cancelled.get() || Thread.currentThread().isInterrupted()) return null;
                    total += count;
                    if (total > MAX_HTML_BYTES) return null;
                    output.write(buffer, 0, count);
                }
                bytes = output.toByteArray();
            }
            String html = new String(bytes, StandardCharsets.UTF_8);
            String text = extractArticleText(html, number);
            if (text.isEmpty() || text.length() > MAX_RETURNED_TEXT_CHARS || !hasExpectedArticleHeading(text, number)) return null;
            String updatedAt = extractUpdatedAt(html);
            JSObject article = new JSObject();
            article.put("number", number);
            article.put("url", "https://aci.gov.it" + path);
            article.put("text", text);
            if (!updatedAt.isEmpty()) article.put("sourceUpdatedAt", updatedAt);
            return article;
        } finally {
            connection.disconnect();
            task.connection = null;
        }
    }

    private String extractArticleText(String html, String articleNumber) {
        Matcher matcher = ARTICLE_TAG.matcher(html);
        StringBuilder content = new StringBuilder();
        while (matcher.find()) {
            String attributes = matcher.group(1);
            Matcher classMatcher = CLASS_ATTR.matcher(attributes);
            Matcher idMatcher = ID_ATTR.matcher(attributes);
            if (!classMatcher.find() || !hasClassToken(classMatcher.group(1), "comma") || !idMatcher.find() || !idMatcher.group(1).startsWith("comma-")) continue;
            String plain = Html.fromHtml(matcher.group(2), Html.FROM_HTML_MODE_LEGACY).toString();
            plain = plain.replace('\u00a0', ' ').replace('\r', '\n').replaceAll("[\\t ]+", " ").replaceAll(" *\\n *", "\n").trim();
            if (plain.isEmpty()) continue;
            if (content.length() > 0) content.append('\n');
            content.append(plain);
        }
        return content.toString().trim();
    }

    private boolean hasClassToken(String classes, String target) {
        for (String item : classes.split("\\s+")) if (target.equals(item)) return true;
        return false;
    }

    private boolean hasExpectedArticleHeading(String text, String number) {
        return text.matches("(?is)^Art\\.\\s*" + Pattern.quote(number) + "(?:\\s|\\.|$).*");
    }

    private String extractUpdatedAt(String html) {
        Matcher meta = UPDATE_META.matcher(html);
        if (meta.find()) return meta.group(1).trim();
        Matcher visible = VISIBLE_UPDATE.matcher(html);
        return visible.find() ? visible.group(1).trim() : "";
    }

    private JSObject dictationResult(String status, String text) {
        JSObject result = new JSObject();
        result.put("status", status);
        result.put("text", text);
        return result;
    }

    @Override
    protected void handleOnDestroy() {
        for (RetrievalTask task : new ArrayList<>(retrievals.values())) task.cancel();
        retrievals.clear();
        sourceExecutor.shutdownNow();
    }

    private final class RetrievalTask {
        private final String requestId;
        private final PluginCall call;
        private final List<String> articleNumbers;
        private final AtomicBoolean cancelled = new AtomicBoolean(false);
        private final AtomicBoolean completed = new AtomicBoolean(false);
        private volatile HttpsURLConnection connection;
        private volatile Future<?> future;

        private RetrievalTask(String requestId, PluginCall call, List<String> articleNumbers) {
            this.requestId = requestId;
            this.call = call;
            this.articleNumbers = articleNumbers;
        }

        private void cancel() {
            cancelled.set(true);
            HttpsURLConnection active = connection;
            if (active != null) active.disconnect();
            Future<?> job = future;
            if (job != null) job.cancel(true);
            JSObject result = new JSObject();
            result.put("articles", new JSArray());
            result.put("cancelled", true);
            resolve(result);
        }

        private void resolve(JSObject result) {
            if (completed.compareAndSet(false, true)) call.resolve(result);
        }
    }
}
