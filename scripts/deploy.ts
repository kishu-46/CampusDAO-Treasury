import "dotenv/config";
import { config as loadEnv } from "dotenv";
import { network } from "hardhat";

loadEnv({ path: "frontend/.env.local" });

async function main() {
  const { ethers, networkName } = await network.getOrCreate();
  const signers = await ethers.getSigners();
  const deployer = signers[0];

  if (!deployer) {
    throw new Error("No deployer account found. Check PRIVATE_KEY in .env for live networks.");
  }

  console.log(`\nDeploying StudentClubDAO on network: ${networkName}`);
  console.log(`Deployer / Club Admin: ${deployer.address}`);

  const balance = await ethers.provider.getBalance(deployer.address);
  console.log(`Deployer Balance: ${ethers.formatEther(balance)} ETH`);

  const DAOFactory = await ethers.getContractFactory("StudentClubDAO", deployer);
  const dao = await DAOFactory.deploy();
  await dao.waitForDeployment();

  const contractAddress = await dao.getAddress();
  console.log(`\nStudentClubDAO deployed at: ${contractAddress}`);

  const configuredAdmin = process.env.NEXT_PUBLIC_ADMIN_ADDRESS?.trim();
  if (configuredAdmin) {
    if (!ethers.isAddress(configuredAdmin)) {
      throw new Error("NEXT_PUBLIC_ADMIN_ADDRESS in frontend/.env.local is not a valid Ethereum address.");
    }
    if (configuredAdmin.toLowerCase() !== deployer.address.toLowerCase()) {
      const transferTx = await dao.transferOwnership(configuredAdmin);
      await transferTx.wait();
      console.log(`Transferred DAO ownership to: ${configuredAdmin}`);

      if (networkName === "localhost" || networkName === "hardhat") {
        const fundingTx = await deployer.sendTransaction({
          to: configuredAdmin,
          value: ethers.parseEther("1"),
        });
        await fundingTx.wait();
        console.log("Funded the local admin wallet with 1 test ETH for transaction fees.");
      }
    }
  }

  // Optionally onboard members supplied through INITIAL_MEMBERS.
  const envMembers = (process.env.INITIAL_MEMBERS || "")
    .split(",")
    .map((addr) => addr.trim())
    .filter((addr) => ethers.isAddress(addr) && addr.toLowerCase() !== deployer.address.toLowerCase());

  // Start with only the deployer as a member unless INITIAL_MEMBERS is provided.
  const initialMembers = envMembers;

  if (initialMembers.length > 0) {
    const tx = await dao.batchAddMembers(initialMembers);
    await tx.wait();
    console.log(`Added ${initialMembers.length} initial club members:`);
    for (const member of initialMembers) {
      console.log(`  - ${member}`);
    }
  }

  // On local Hardhat node, seed initial treasury ETH + an example proposal for instant testing
  if (networkName === "localhost" || networkName === "hardhat") {
    const depositTx = await dao.deposit({ value: ethers.parseEther("10") });
    await depositTx.wait();
    console.log(`Seeded local treasury with 10 ETH.`);

    const recipient = signers[4]?.address || deployer.address;
    const proposalTx = await dao.createProposal(
      "Spring Hackathon Venue & Catering",
      "Events | Venue reservation, Wi-Fi upgrade, and pizza for 120 student hackers.",
      recipient,
      ethers.parseEther("1.5"),
      10
    );
    await proposalTx.wait();
    console.log(`Created sample active proposal #0 (10-minute voting window, recipient: ${recipient}).`);
  }

  console.log("\n========================================================");
  console.log("Copy this contract address into frontend/.env.local:");
  console.log(`NEXT_PUBLIC_CONTRACT_ADDRESS=${contractAddress}`);
  console.log("========================================================\n");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
