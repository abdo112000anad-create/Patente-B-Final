package it.patenteb.sideload.v29;

import okhttp3.CertificatePinner;
import org.junit.Test;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

public class LegalAssistantPinPolicyTest {
    private static final String ENDPOINT = "https://" + LegalAssistantPinPolicy.PINNED_HOST + "/ask";

    @Test public void permitsOnlyTheExpectedHttpsWorkerEndpoint() {
        assertTrue(LegalAssistantPinPolicy.isAllowedEndpoint(ENDPOINT));
        assertTrue(LegalAssistantPinPolicy.isAllowedEndpoint("https://" + LegalAssistantPinPolicy.PINNED_HOST.toUpperCase() + "/ask"));
        assertTrue(LegalAssistantPinPolicy.isAllowedEndpoint(ENDPOINT.replace("/ask", ":443/ask")));
        assertFalse(LegalAssistantPinPolicy.isAllowedEndpoint("http://" + LegalAssistantPinPolicy.PINNED_HOST + "/ask"));
        assertFalse(LegalAssistantPinPolicy.isAllowedEndpoint("https://evil.example/ask"));
        assertFalse(LegalAssistantPinPolicy.isAllowedEndpoint("https://" + LegalAssistantPinPolicy.PINNED_HOST + "/other"));
        assertFalse(LegalAssistantPinPolicy.isAllowedEndpoint(ENDPOINT + "?redirect=evil"));
        assertFalse(LegalAssistantPinPolicy.isAllowedEndpoint(ENDPOINT + "#fragment"));
        assertFalse(LegalAssistantPinPolicy.isAllowedEndpoint("https://user@" + LegalAssistantPinPolicy.PINNED_HOST + "/ask"));
        assertFalse(LegalAssistantPinPolicy.isAllowedEndpoint("https://" + LegalAssistantPinPolicy.PINNED_HOST + ":8443/ask"));
        assertFalse(LegalAssistantPinPolicy.isAllowedEndpoint(null));
    }

    @Test public void certificatePinnerRequiresTwoExplicitPinsForTheSingleAllowedHost() {
        CertificatePinner pinner = LegalAssistantPinPolicy.createCertificatePinner();
        assertNotNull(pinner);
        assertEquals(2, pinner.findMatchingPins(LegalAssistantPinPolicy.PINNED_HOST).size());
        assertTrue(pinner.findMatchingPins("unrelated.example").isEmpty());
    }
}
