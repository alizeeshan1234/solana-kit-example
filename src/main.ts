import {
  airdropFactory,
  appendTransactionMessageInstructions,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  createTransactionMessage,
  generateKeyPairSigner,
  getSignatureFromTransaction,
  lamports,
  pipe,
  sendAndConfirmTransactionFactory,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners
} from "@solana/kit";

import { getCreateAccountInstruction } from "@solana-program/system";

import {
  getInitializeMintInstruction,
  getMintSize,
  TOKEN_2022_PROGRAM_ADDRESS,
  fetchMint,
  getCreateAssociatedTokenInstruction,
  findAssociatedTokenPda,
  getMintToInstruction
} from "@solana-program/token-2022";
import { fetchSysvarClock, SYSVAR_CLOCK_ADDRESS } from "@solana/sysvars";
import { encode } from "node:punycode";

const rpc = createSolanaRpc("http://localhost:8899");
const rpcSubscriptions = createSolanaRpcSubscriptions("ws://localhost:8900");

const feePayer = await generateKeyPairSigner();

await airdropFactory({ rpc, rpcSubscriptions })({
  recipientAddress: feePayer.address,
  lamports: lamports(2_000_000_000n),
  commitment: "confirmed"
});

const mint = await generateKeyPairSigner();
let space = BigInt(getMintSize());
let rent = await rpc.getMinimumBalanceForRentExemption(space).send();

const createAccountIx = getCreateAccountInstruction({
    payer: feePayer,
    newAccount: mint,
    lamports: rent,
    space,
    programAddress: TOKEN_2022_PROGRAM_ADDRESS
});

const initializeMintAccountIx = getInitializeMintInstruction({
    mint: mint.address,
    decimals: 9,
    mintAuthority: feePayer.address
});

const instructions = [createAccountIx, initializeMintAccountIx];

const { value: latestBlockhash } = await rpc.getLatestBlockhash().send();

const transactionMessage = pipe(
  createTransactionMessage({ version: 0 }), 
  (tx) => setTransactionMessageFeePayerSigner(feePayer, tx), 
  (tx) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, tx),
  (tx) => appendTransactionMessageInstructions(instructions, tx) 
);

const signedTransaction = await signTransactionMessageWithSigners(transactionMessage);

await sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions })(
  signedTransaction as typeof signedTransaction & { lifetimeConstraint: { lastValidBlockHeight: bigint } },
  { commitment: "confirmed" }
);

const transactionSignature = getSignatureFromTransaction(signedTransaction);

console.log("Mint Address:", mint.address);
console.log("Transaction Signature:", transactionSignature);

const accountInfo = await rpc.getAccountInfo(mint.address).send();
console.log(accountInfo);

const mintAccount = await fetchMint(rpc, mint.address);
console.log(mintAccount);

const [tokenAccountAddress] = await findAssociatedTokenPda({
  owner: feePayer.address,
  mint: mint.address,
  tokenProgram: TOKEN_2022_PROGRAM_ADDRESS
});

const createAtaIx = getCreateAssociatedTokenInstruction({
  payer: feePayer,
  owner: feePayer.address,
  mint: mint.address,
  ata: tokenAccountAddress,
  tokenProgram: TOKEN_2022_PROGRAM_ADDRESS
});

const { value: latestBlockhash2 } = await rpc.getLatestBlockhash().send();

const ataTransactionMessage = pipe(
  createTransactionMessage({ version: 0 }),
  (tx) => setTransactionMessageFeePayerSigner(feePayer, tx),
  (tx) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash2, tx),
  (tx) => appendTransactionMessageInstructions([createAtaIx], tx)
);

const signedAtaTx = await signTransactionMessageWithSigners(ataTransactionMessage);

await sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions })(
  signedAtaTx as typeof signedAtaTx & { lifetimeConstraint: { lastValidBlockHeight: bigint } },
  { commitment: "confirmed" }
);

console.log("Token Account Address:", tokenAccountAddress);

const mintToIx = getMintToInstruction({
  mint: mint.address,
  token: tokenAccountAddress,
  mintAuthority: feePayer,
  amount: 100n * 10n ** 9n  // 100 tokens with 9 decimals
});

const { value: latestBlockhash3 } = await rpc.getLatestBlockhash().send();

const mintToTxMessage = pipe(
  createTransactionMessage({ version: 0 }),
  (tx) => setTransactionMessageFeePayerSigner(feePayer, tx),
  (tx) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash3, tx),
  (tx) => appendTransactionMessageInstructions([mintToIx], tx)
);

const signedMintToTx = await signTransactionMessageWithSigners(mintToTxMessage);

await sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions })(
  signedMintToTx as typeof signedMintToTx & { lifetimeConstraint: { lastValidBlockHeight: bigint } },
  { commitment: "confirmed" }
);

console.log("Minted 100 tokens to:", tokenAccountAddress);

let clockSysvarAccountInfo = await rpc.getAccountInfo(SYSVAR_CLOCK_ADDRESS, { encoding: "base64" }).send();
console.log(clockSysvarAccountInfo);

const clock = await fetchSysvarClock(rpc);
console.log(clock);