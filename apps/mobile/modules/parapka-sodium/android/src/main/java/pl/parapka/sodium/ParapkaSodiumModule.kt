package pl.parapka.sodium

import com.goterl.lazysodium.SodiumAndroid
import com.sun.jna.NativeLong
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.SecureRandom

// Synchronous like the domain Sodium contract. Check every fixed-size input
// before crossing JNA; libsodium itself doesn't receive these buffer lengths.
class ParapkaSodiumModule : Module() {
  private val sodium by lazy { SodiumAndroid().also { check(it.sodium_init() >= 0) } }
  private val random = SecureRandom()

  private fun output(size: Int, fill: (ByteArray) -> Int): ByteArray =
    ByteArray(size).also { check(fill(it) == 0) { "Sodium operation failed" } }

  override fun definition() = ModuleDefinition {
    Name("ParapkaSodium")

    Function("randomBytes") { count: Int ->
      require(count in 0..1048576)
      ByteArray(count).also { random.nextBytes(it) }
    }
    Function("signKeys") { seed: ByteArray? ->
      val pk = ByteArray(32)
      val sk = output(64) {
        if (seed == null) sodium.crypto_sign_keypair(pk, it)
        else {
          require(seed.size == 32)
          sodium.crypto_sign_seed_keypair(pk, it, seed)
        }
      }
      pk + sk
    }
    Function("sign") { msg: ByteArray, sk: ByteArray ->
      require(sk.size == 64)
      output(64) { sodium.crypto_sign_detached(it, null, msg, msg.size.toLong(), sk) }
    }
    Function("verify") { sig: ByteArray, msg: ByteArray, pk: ByteArray ->
      sig.size == 64 && pk.size == 32 &&
        sodium.crypto_sign_verify_detached(sig, msg, msg.size.toLong(), pk) == 0
    }
    Function("kxKeys") {
      val pk = ByteArray(32)
      pk + output(32) { sodium.crypto_kx_keypair(pk, it) }
    }
    Function("session") { client: Boolean, pk: ByteArray, sk: ByteArray, peer: ByteArray ->
      require(pk.size == 32 && sk.size == 32 && peer.size == 32)
      val rx = ByteArray(32)
      val tx = output(32) {
        if (client) sodium.crypto_kx_client_session_keys(rx, it, pk, sk, peer)
        else sodium.crypto_kx_server_session_keys(rx, it, pk, sk, peer)
      }
      rx + tx
    }
    Function("encrypt") { msg: ByteArray, ad: ByteArray, nonce: ByteArray, key: ByteArray ->
      require(nonce.size == 24 && key.size == 32)
      output(msg.size + 16) {
        sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
          it, null, msg, msg.size.toLong(), ad, ad.size.toLong(), null, nonce, key)
      }
    }
    Function("decrypt") { msg: ByteArray, ad: ByteArray, nonce: ByteArray, key: ByteArray ->
      require(nonce.size == 24 && key.size == 32 && msg.size >= 16)
      output(msg.size - 16) {
        sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
          it, null, null, msg, msg.size.toLong(), ad, ad.size.toLong(), nonce, key)
      }
    }
    Function("hash") { n: Int, data: ByteArray, key: ByteArray? ->
      require(n in 16..64 && (key == null || key.size in 16..64))
      output(n) { sodium.crypto_generichash(it, n, data, data.size.toLong(), key, key?.size ?: 0) }
    }
    Function("derive") { n: Int, id: Double, context: String, key: ByteArray ->
      val ctx = context.toByteArray()
      require(n in 16..64 && ctx.size == 8 && key.size == 32)
      require(id in 0.0..9007199254740991.0 && id == id.toLong().toDouble())
      output(n) { sodium.crypto_kdf_derive_from_key(it, n, id.toLong(), ctx, key) }
    }
    Function("pwhash") { n: Int, password: ByteArray, salt: ByteArray ->
      require(n in 16..64 && salt.size == 16)
      // libsodium Argon2id13, interactive limits (same as web).
      output(n) {
        sodium.crypto_pwhash(it, n.toLong(), password, password.size.toLong(),
          salt, 2L, NativeLong(67108864L), 2)
      }
    }
  }
}
