import { bitcoin, createBTCLocker } from "./packages/core/dist/esm/index.js";
import * as ecc from 'tiny-secp256k1';
import { ECPairFactory } from 'ecpair';

const ECPair = ECPairFactory(ecc);

async function run() {
  const locker = await createBTCLocker("testnet");

  // Find a private key that generates a public key containing 0x63 (OP_IF)
  let privKey;
  let pubKey;
  let attempts = 0;
  while (true) {
    const keyPair = ECPair.makeRandom({ network: bitcoin.networks.testnet });
    if (keyPair.publicKey.includes(bitcoin.opcodes.OP_IF)) {
      privKey = keyPair.privateKey.toString('hex');
      pubKey = keyPair.publicKey.toString('hex');
      console.log(`Found pubkey with OP_IF after ${attempts} attempts: ${pubKey}`);
      break;
    }
    attempts++;
  }

  // Create timelock script
  const scriptData = await locker.createTimelockScript(100, pubKey);
  console.log("Script type:", scriptData.type);
  console.log("Redeem script:", scriptData.redeemScript);

  // Create a mock PSBT spending this script
  const psbt = new bitcoin.Psbt({ network: bitcoin.networks.testnet });

  const witnessScript = Buffer.from(scriptData.redeemScript, "hex");
  const p2wsh = bitcoin.payments.p2wsh({
    redeem: { output: witnessScript, network: bitcoin.networks.testnet },
    network: bitcoin.networks.testnet,
  });

  psbt.addInput({
    hash: Buffer.alloc(32).toString('hex'),
    index: 0,
    sequence: 0xfffffffe, // enable nLockTime
    witnessScript,
    witnessUtxo: {
      script: p2wsh.output,
      value: BigInt(100000),
    },
  });

  psbt.setLocktime(100);
  psbt.addOutput({ address: p2wsh.address, value: BigInt(90000) });

  const unsignedHex = psbt.toBase64();

  // Try to sign
  try {
    const signedHex = await locker.signTransaction(unsignedHex, privKey);
    console.log("Successfully signed!");

    // Let's decode the transaction and check the witness
    const tx = bitcoin.Transaction.fromHex(signedHex);
    console.log("Witness stack size:", tx.ins[0].witness.length);
    for (let i = 0; i < tx.ins[0].witness.length; i++) {
      console.log(`Witness ${i}:`, tx.ins[0].witness[i].toString('hex'));
    }
  } catch (e) {
    console.error("Signing failed:", e);
  }
}

run().catch(console.error);
