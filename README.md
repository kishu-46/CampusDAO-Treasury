# CampusDAO Treasury — Student Club Treasury DAO

A full-stack Web3 decentralized autonomous organization (DAO) application for managing a student club's on-chain ETH treasury. Verified club members operate under strict **1-Member-1-Vote** governance to submit expense proposals, cast transparent ballots, and automatically execute treasury payouts once quorum (30%) and simple majority (`For > Against`) are reached.

> **Testnet Notice:** Designed for Ethereum Sepolia testnet and local Hardhat demonstrations. Do not hold mainnet real funds in this unaudited educational contract.

---

## Architecture & Folder Structure

```text
.
├── contracts/
│   ├── StudentClubDAO.sol          # Core Ownable + ReentrancyGuard treasury DAO
│   └── MockReentrantRecipient.sol  # Reentrancy attack test fixture
├── scripts/
│   └── deploy.ts                   # Hardhat deployment & initial member onboarding
├── test/
│   └── StudentClubDAO.test.ts      # Full Hardhat + Chai unit test suite
├── frontend/                       # Next.js (App Router), TypeScript, Tailwind CSS
│   └── src/
│       ├── app/                    # Root layout, global CSS, main dashboard page
│       ├── components/             # Navbar, TreasuryOverview, ProposalsFeed, ProposalCard,
│       │                           # CreateProposalPanel, MemberRosterPanel, Providers
│       └── lib/                    # Contract ABI, wagmi/RainbowKit config, formatters
├── hardhat.config.ts               # Solidity 0.8.24 + Sepolia & Localhost networks
├── .env.example                    # Root + frontend environment variable template
└── package.json                    # Root scripts for Hardhat & Next.js
```

### Smart Contract Rules (`StudentClubDAO.sol`)
- **1-Member-1-Vote:** `isMember[address]` and `memberCount` prevent outsiders from buying votes or double-voting.
- **Admin Membership Controls:** `owner` (`Ownable`) can add (`addMember`, `batchAddMembers`) and remove (`removeMember`) verified club members.
- **Treasury Vault:** Anyone can fund the treasury via `deposit()` or plain ETH transfers (`receive()`), emitting `FundsDeposited`.
- **Proposal & Voting Lifecycle:**
  - Any verified member can submit an expense proposal with a deadline in minutes (`createProposal`), provided `amount <= address(this).balance` and `recipient != address(0)`.
  - Verified members cast one vote (`0 = Against`, `1 = For`, `2 = Abstain`) before the deadline (`vote`).
  - Once the deadline passes, any verified member can call `executeProposal` if at least **30% of `memberCount`** voted (quorum) and `votesFor > votesAgainst`. Uses `ReentrancyGuard` and safe `.call{value: amount}("")`.

---

## Step 1: Install Dependencies

Run from the repository root:

```powershell
npm install
npm install --prefix frontend
```

Create environment files from the templates:

```powershell
Copy-Item .env.example .env
Copy-Item frontend\.env.example frontend\.env.local
```

---

## Step 2: Run Hardhat Tests & Deploy

### Compile & Run Unit Tests
```powershell
npm run compile
npm test
```

### Option A — Deploy to Local Hardhat Network (Instant Demo)
Start a local Hardhat JSON-RPC node in Terminal 1:

```powershell
npm run node
```

In Terminal 2, deploy `StudentClubDAO`, seed 10 ETH, and create a sample proposal. The deployer is the only member by default; add your chosen wallets from the Admin Panel after connecting:

```powershell
npm run deploy:local
```

Copy the printed contract address into `frontend/.env.local` and set `NEXT_PUBLIC_DEFAULT_CHAIN=localhost`:

```dotenv
NEXT_PUBLIC_CONTRACT_ADDRESS=0x5FbDB2315678afecb367f032d93F642f64180aa3
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=demo-campusdao-project-id
NEXT_PUBLIC_DEFAULT_CHAIN=localhost
NEXT_PUBLIC_LOCAL_RPC_URL=http://127.0.0.1:8545
```

### Option B — Deploy to Ethereum Sepolia Testnet
1. Fill in `.env` at the repository root:
   ```dotenv
   SEPOLIA_RPC_URL=https://eth-sepolia.g.alchemy.com/v2/YOUR_ALCHEMY_API_KEY
   PRIVATE_KEY=0xYOUR_TESTNET_DEPLOYER_PRIVATE_KEY
   INITIAL_MEMBERS=0xMemberAddress1,0xMemberAddress2
   ```
2. Run deployment:
   ```powershell
   npm run deploy:sepolia
   ```
3. Paste the deployed address into `frontend/.env.local`:
   ```dotenv
   NEXT_PUBLIC_CONTRACT_ADDRESS=0xYourSepoliaDeployedAddress
   NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=YOUR_WALLETCONNECT_PROJECT_ID
   NEXT_PUBLIC_DEFAULT_CHAIN=sepolia
   NEXT_PUBLIC_SEPOLIA_RPC_URL=https://eth-sepolia.g.alchemy.com/v2/YOUR_ALCHEMY_API_KEY
   ```

---

## Step 3: Configure MetaMask

### For Ethereum Sepolia Testnet
1. Install the [MetaMask browser extension](https://metamask.io/download/) if not already installed.
2. In MetaMask, open the network selector and enable **Show test networks**, then select **Sepolia**.
3. Claim free Sepolia testnet ETH from a faucet (e.g., [Google Cloud Web3 Faucet](https://cloud.google.com/application/web3/faucet/ethereum/sepolia) or [Alchemy Sepolia Faucet](https://www.alchemy.com/faucets/ethereum-sepolia)).
4. If you connect on the wrong network (such as Ethereum Mainnet), the **CampusDAO Treasury** navbar will display a one-click **Switch to Sepolia** button.

### For Local Hardhat Testing
1. Add a custom network in MetaMask:
   - **Network Name:** `Hardhat Local`
   - **RPC URL:** `http://127.0.0.1:8545`
   - **Chain ID:** `31337`
   - **Currency Symbol:** `ETH`
2. Import the test private key printed by `npm run node` for Account #0 (the Club Admin / deployer). Other accounts are not members until the admin adds them in the frontend.

---

## Step 4: Run the Frontend & Demonstrate an End-to-End Cycle

Start the Next.js development server:

```powershell
npm run dev
```

Open [http://localhost:4000](http://localhost:4000) in your browser and run through the full DAO lifecycle:

1. **Connect MetaMask:** Click **Connect MetaMask** in the top navigation bar. Verify your **Admin** / **Verified Member** badge and network indicator.
2. **Fund Treasury:** Click **Fund Treasury**, enter an ETH amount (e.g., `0.1` ETH), and confirm the deposit transaction in MetaMask.
3. **Manage Members (Admin):** Use the **Admin Panel** under *Verified Member Roster* to onboard additional student wallet addresses (single or batch-add).
4. **Create Proposal:** In *Create Expense Proposal*, enter a title, category, description, recipient wallet address, ETH amount, and a short voting window (e.g., `2` minutes for a live demo). Confirm in MetaMask.
5. **Vote Transparently:** In the **Active** proposals tab, click **Vote For**, **Vote Against**, or **Abstain** from verified member wallets. Watch the live countdown, vote breakdown bar, and 30% quorum meter update.
6. **Execute Payout:** Once the voting countdown reaches `Voting ended` and quorum + majority approval are met, switch to the **Ready to Execute** tab and click **Execute Payout**. Confirm in MetaMask to transfer ETH directly from the treasury to the recipient and view the transaction hash / Sepolia Etherscan link.
