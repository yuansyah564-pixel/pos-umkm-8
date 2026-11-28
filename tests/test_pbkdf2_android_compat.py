from pathlib import Path
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
source = root / "native/server/Pbkdf2Sha256.java"
assert source.is_file(), "PBKDF2 Android helper is missing"
text = source.read_text(encoding="utf-8")
assert 'Mac.getInstance(HMAC)' in text
assert 'SecretKeyFactory' not in text

harness = r'''package id.posmini.tokokelontong;
import java.util.Arrays;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
public final class Pbkdf2CompatibilityTest {
  private static String hex(byte[] data) {
    StringBuilder out = new StringBuilder();
    for (byte b : data) out.append(String.format("%02x", b & 0xff));
    return out.toString();
  }
  private static void check(String password, byte[] salt, int iterations, int bits) throws Exception {
    byte[] actual = Pbkdf2Sha256.derive(password.toCharArray(), salt, iterations, bits);
    byte[] expected = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
      .generateSecret(new PBEKeySpec(password.toCharArray(), salt, iterations, bits)).getEncoded();
    if (!Arrays.equals(actual, expected)) throw new AssertionError("Mismatch for iteration count " + iterations);
  }
  public static void main(String[] args) throws Exception {
    byte[] vector = Pbkdf2Sha256.derive("password".toCharArray(), "salt".getBytes("UTF-8"), 1, 256);
    if (!"120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b".equals(hex(vector)))
      throw new AssertionError("RFC 7914 PBKDF2-HMAC-SHA256 vector failed: " + hex(vector));
    check("password", "salt".getBytes("UTF-8"), 120000, 256);
    check("Karyawan-123", new byte[]{0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15}, 120000, 256);
    check("PIN-测试-123", "umkm-pos-salt".getBytes("UTF-8"), 4096, 256);
    System.out.println("PBKDF2-HMAC-SHA256 RFC vector and JCA compatibility OK");
  }
}'''
with tempfile.TemporaryDirectory() as td:
    td = Path(td)
    harness_file = td / "Pbkdf2CompatibilityTest.java"
    harness_file.write_text(harness, encoding="utf-8")
    subprocess.run(["javac", "-encoding", "UTF-8", "-d", str(td), str(source), str(harness_file)], check=True)
    result = subprocess.run(["java", "-cp", str(td), "id.posmini.tokokelontong.Pbkdf2CompatibilityTest"], check=True, text=True, capture_output=True)
    print(result.stdout.strip())
