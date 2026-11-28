package id.posmini.tokokelontong;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.CharBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** RFC 2898 PBKDF2-HMAC-SHA256 using Android's broadly available HmacSHA256 primitive. */
public final class Pbkdf2Sha256 {
    private static final String HMAC = "HmacSHA256";
    private static final int HMAC_BYTES = 32;

    private Pbkdf2Sha256() {}

    public static byte[] derive(char[] password, byte[] salt, int iterations, int keyLengthBits) throws Exception {
        if (password == null || salt == null) throw new IllegalArgumentException("Password and salt are required");
        if (iterations < 1) throw new IllegalArgumentException("Iterations must be positive");
        if (keyLengthBits < 8 || (keyLengthBits % 8) != 0) throw new IllegalArgumentException("Key length must be a positive whole number of bytes");

        byte[] passwordBytes = null;
        byte[] output = new byte[keyLengthBits / 8];
        try {
            ByteBuffer encoded = StandardCharsets.UTF_8.newEncoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT)
                .encode(CharBuffer.wrap(password));
            passwordBytes = new byte[encoded.remaining()];
            encoded.get(passwordBytes);

            Mac mac = Mac.getInstance(HMAC);
            mac.init(new SecretKeySpec(passwordBytes, HMAC));
            int blocks = (output.length + HMAC_BYTES - 1) / HMAC_BYTES;
            int outputOffset = 0;
            for (int block = 1; block <= blocks; block++) {
                ByteBuffer firstInput = ByteBuffer.allocate(salt.length + 4).order(ByteOrder.BIG_ENDIAN);
                firstInput.put(salt).putInt(block);
                byte[] u = mac.doFinal(firstInput.array());
                byte[] aggregate = u.clone();
                for (int round = 1; round < iterations; round++) {
                    byte[] next = mac.doFinal(u);
                    Arrays.fill(u, (byte) 0);
                    u = next;
                    for (int j = 0; j < HMAC_BYTES; j++) aggregate[j] ^= u[j];
                }
                int count = Math.min(HMAC_BYTES, output.length - outputOffset);
                System.arraycopy(aggregate, 0, output, outputOffset, count);
                outputOffset += count;
                Arrays.fill(u, (byte) 0);
                Arrays.fill(aggregate, (byte) 0);
            }
            return output;
        } catch (CharacterCodingException ex) {
            Arrays.fill(output, (byte) 0);
            throw new IllegalArgumentException("Password contains invalid Unicode", ex);
        } catch (Exception ex) {
            Arrays.fill(output, (byte) 0);
            throw ex;
        } finally {
            if (passwordBytes != null) Arrays.fill(passwordBytes, (byte) 0);
            Arrays.fill(password, '\0');
        }
    }
}
