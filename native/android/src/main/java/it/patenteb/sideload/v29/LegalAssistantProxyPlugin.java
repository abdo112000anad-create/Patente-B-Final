package it.patenteb.sideload.v29;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import okhttp3.Call;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.ResponseBody;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/** Android-only HTTPS client for the legal proxy; never exposes the Gemini key. */
@CapacitorPlugin(name = "LegalAssistantProxy")
public class LegalAssistantProxyPlugin extends Plugin {
    private static final int MAX_QUESTION_CODE_POINTS = 200;
    private static final int MAX_TOKEN_LENGTH = 8192;
    private static final int MAX_RESPONSE_BYTES = 16384;
    private static final MediaType JSON = MediaType.parse("application/json; charset=utf-8");
    private static final Pattern JWT = Pattern.compile("^[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$");
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();
    private static final OkHttpClient HTTP = new OkHttpClient.Builder()
        .certificatePinner(LegalAssistantPinPolicy.createCertificatePinner())
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .writeTimeout(8, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .retryOnConnectionFailure(false)
        .build();

    @PluginMethod
    public void ask(PluginCall call) {
        final String endpoint = call.getString("endpoint");
        final String question = call.getString("question");
        final String firebaseIdToken = call.getString("firebaseIdToken");
        final String appCheckToken = call.getString("appCheckToken");
        if (!LegalAssistantPinPolicy.isAllowedEndpoint(endpoint) || question == null || question.trim().isEmpty()
            || question.codePointCount(0, question.length()) > MAX_QUESTION_CODE_POINTS
            || !validToken(firebaseIdToken) || !validToken(appCheckToken)) {
            call.reject("proxy-request-invalid");
            return;
        }
        try {
            EXECUTOR.execute(() -> performRequest(call, endpoint, question.trim(), firebaseIdToken, appCheckToken));
        } catch (RuntimeException ignored) {
            call.reject("proxy-unavailable");
        }
    }

    private static boolean validToken(String value) {
        return value != null && value.length() <= MAX_TOKEN_LENGTH && JWT.matcher(value).matches();
    }

    private static void performRequest(PluginCall call, String endpoint, String question, String firebaseIdToken, String appCheckToken) {
        try {
            byte[] requestBytes = new JSONObject().put("question", question).toString().getBytes(StandardCharsets.UTF_8);
            RequestBody body = RequestBody.create(JSON, requestBytes);
            Request request = new Request.Builder()
                .url(endpoint)
                .post(body)
                .header("Accept", "application/json")
                .header("Cache-Control", "no-store")
                .header("Authorization", "Bearer " + firebaseIdToken)
                .header("X-Firebase-AppCheck", appCheckToken)
                .build();
            // OkHttp performs CA/hostname validation and CertificatePinner verification
            // during TLS handshake, before it transmits request headers or the question.
            Call httpCall = HTTP.newCall(request);
            try (Response response = httpCall.execute()) {
                if (!response.isSuccessful()) {
                    call.reject("proxy-request-failed");
                    return;
                }
                ResponseBody responseBody = response.body();
                if (responseBody == null || (responseBody.contentLength() > MAX_RESPONSE_BYTES)) {
                    call.reject("proxy-response-invalid");
                    return;
                }
                byte[] responseBytes;
                try (InputStream input = responseBody.byteStream()) {
                    responseBytes = readBounded(input, MAX_RESPONSE_BYTES);
                }
                JSONObject payload = new JSONObject(new String(responseBytes, StandardCharsets.UTF_8));
                String answer = payload.optString("answer", "").trim();
                if (answer.isEmpty() || answer.codePointCount(0, answer.length()) > 4000) {
                    call.reject("proxy-response-invalid");
                    return;
                }
                JSObject result = new JSObject();
                result.put("answer", answer);
                call.resolve(result);
            }
        } catch (Exception ignored) {
            // Never log or return tokens, response bodies, host errors, or TLS internals.
            call.reject("proxy-connection-failed");
        }
    }

    private static byte[] readBounded(InputStream input, int maximum) throws Exception {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[1024];
        int total = 0;
        int read;
        while ((read = input.read(buffer)) != -1) {
            total += read;
            if (total > maximum) throw new IllegalStateException("response too large");
            output.write(buffer, 0, read);
        }
        return output.toByteArray();
    }
}
