import { expect } from "chai";
import { network } from "hardhat";

describe("StudentClubDAO", function () {
  async function deployFixture() {
    const { ethers, networkHelpers } = await network.create();
    const [owner, alice, bob, carol, dave, outsider] = await ethers.getSigners();

    const DAOFactory = await ethers.getContractFactory("StudentClubDAO");
    const dao = await DAOFactory.deploy();
    await dao.waitForDeployment();

    return { ethers, networkHelpers, dao, owner, alice, bob, carol, dave, outsider };
  }

  async function fundedDaoWithMembersFixture() {
    const ctx = await deployFixture();
    const { dao, owner, alice, bob, carol, ethers } = ctx;

    // Onboard 3 more members -> total 4 members (30% quorum = 2 votes)
    await dao.connect(owner).batchAddMembers([alice.address, bob.address, carol.address]);

    // Fund treasury with 10 ETH
    await dao.connect(owner).deposit({ value: ethers.parseEther("10") });

    return ctx;
  }

  describe("Membership Management", function () {
    it("sets deployer as owner and founding verified member", async function () {
      const { dao, owner } = await deployFixture();
      expect(await dao.owner()).to.equal(owner.address);
      expect(await dao.isMember(owner.address)).to.equal(true);
      expect(await dao.memberCount()).to.equal(1n);
      expect(await dao.getMembers()).to.deep.equal([owner.address]);
    });

    it("allows owner to add, batch-add, and remove members", async function () {
      const { dao, owner, alice, bob, carol } = await deployFixture();

      await expect(dao.connect(owner).addMember(alice.address))
        .to.emit(dao, "MemberAdded")
        .withArgs(alice.address);

      // batchAddMembers skips already-added alice without reverting
      await dao.connect(owner).batchAddMembers([alice.address, bob.address, carol.address]);
      expect(await dao.memberCount()).to.equal(4n);
      expect(await dao.isMember(bob.address)).to.equal(true);
      expect(await dao.isMember(carol.address)).to.equal(true);

      await expect(dao.connect(owner).removeMember(bob.address))
        .to.emit(dao, "MemberRemoved")
        .withArgs(bob.address);

      expect(await dao.isMember(bob.address)).to.equal(false);
      expect(await dao.memberCount()).to.equal(3n);
    });

    it("rejects unauthorized or invalid membership actions", async function () {
      const { dao, owner, alice, outsider, ethers } = await deployFixture();

      await expect(dao.connect(outsider).addMember(alice.address)).to.be.revertedWithCustomError(
        dao,
        "OwnableUnauthorizedAccount"
      );
      await expect(dao.connect(owner).addMember(ethers.ZeroAddress)).to.be.revertedWithCustomError(
        dao,
        "InvalidAddress"
      );
      await expect(dao.connect(owner).addMember(owner.address)).to.be.revertedWithCustomError(
        dao,
        "AlreadyMember"
      );
      await expect(dao.connect(owner).removeMember(owner.address)).to.be.revertedWithCustomError(
        dao,
        "CannotRemoveOwner"
      );
      await expect(dao.connect(owner).removeMember(outsider.address)).to.be.revertedWithCustomError(
        dao,
        "NotMember"
      );
    });
  });

  describe("Treasury Vault", function () {
    it("accepts ETH via deposit() and plain receive(), emitting FundsDeposited", async function () {
      const { dao, alice, outsider, ethers } = await deployFixture();

      const oneEth = ethers.parseEther("1");
      const halfEth = ethers.parseEther("0.5");

      await expect(dao.connect(alice).deposit({ value: oneEth }))
        .to.emit(dao, "FundsDeposited")
        .withArgs(alice.address, oneEth, oneEth);

      await expect(
        outsider.sendTransaction({
          to: await dao.getAddress(),
          value: halfEth,
        })
      )
        .to.emit(dao, "FundsDeposited")
        .withArgs(outsider.address, halfEth, oneEth + halfEth);

      expect(await dao.getTreasuryBalance()).to.equal(oneEth + halfEth);
    });

    it("rejects zero-value deposits", async function () {
      const { dao, alice } = await deployFixture();
      await expect(dao.connect(alice).deposit({ value: 0 })).to.be.revertedWithCustomError(
        dao,
        "InvalidAmount"
      );
    });
  });

  describe("Proposal Creation", function () {
    it("allows verified members to create proposals with valid parameters", async function () {
      const { dao, alice, dave, ethers } = await fundedDaoWithMembersFixture();
      const amount = ethers.parseEther("1.5");

      await expect(
        dao
          .connect(alice)
          .createProposal("Hackathon Venue", "Deposit for spring hackathon hall", dave.address, amount, 60)
      ).to.emit(dao, "ProposalCreated");

      expect(await dao.proposalCount()).to.equal(1n);
      const proposal = await dao.getProposal(0);
      expect(proposal.proposer).to.equal(alice.address);
      expect(proposal.title).to.equal("Hackathon Venue");
      expect(proposal.recipient).to.equal(dave.address);
      expect(proposal.amount).to.equal(amount);
      expect(proposal.executed).to.equal(false);
      expect(proposal.canceled).to.equal(false);
    });

    it("auto-enrolls wallets when openMembership is enabled (default)", async function () {
      const { dao, owner, dave, outsider, ethers } = await fundedDaoWithMembersFixture();
      expect(await dao.openMembership()).to.equal(true);
      expect(await dao.isMember(outsider.address)).to.equal(false);

      await expect(
        dao.connect(outsider).createProposal("Open Proposal", "Community idea", dave.address, ethers.parseEther("1"), 15)
      )
        .to.emit(dao, "MemberAdded")
        .withArgs(outsider.address);

      expect(await dao.isMember(outsider.address)).to.equal(true);

      await expect(dao.connect(owner).setOpenMembership(false))
        .to.emit(dao, "OpenMembershipUpdated")
        .withArgs(false);
      expect(await dao.openMembership()).to.equal(false);
    });

    it("rejects non-members when openMembership is disabled and invalid proposal inputs", async function () {
      const { dao, owner, alice, dave, outsider, ethers } = await fundedDaoWithMembersFixture();
      await dao.connect(owner).setOpenMembership(false);
      const oneEth = ethers.parseEther("1");

      await expect(
        dao.connect(outsider).createProposal("Unauthorized", "Nope", dave.address, oneEth, 15)
      ).to.be.revertedWithCustomError(dao, "NotMember");

      await expect(
        dao.connect(alice).createProposal("", "Empty title", dave.address, oneEth, 15)
      ).to.be.revertedWithCustomError(dao, "EmptyTitle");

      await expect(
        dao.connect(alice).createProposal("Zero recipient", "Desc", ethers.ZeroAddress, oneEth, 15)
      ).to.be.revertedWithCustomError(dao, "InvalidAddress");

      await expect(
        dao.connect(alice).createProposal("Zero amount", "Desc", dave.address, 0, 15)
      ).to.be.revertedWithCustomError(dao, "InvalidAmount");

      await expect(
        dao
          .connect(alice)
          .createProposal("Over budget", "Desc", dave.address, ethers.parseEther("50"), 15)
      ).to.be.revertedWithCustomError(dao, "InsufficientTreasury");

      await expect(
        dao.connect(alice).createProposal("Zero duration", "Desc", dave.address, oneEth, 0)
      ).to.be.revertedWithCustomError(dao, "InvalidDuration");
    });
  });

  describe("Voting & Cancellation", function () {
    it("supports For (1), Against (0), Abstain (2) and blocks duplicate or non-member votes", async function () {
      const { dao, owner, alice, bob, dave, outsider, ethers } = await fundedDaoWithMembersFixture();
      await dao.connect(owner).setOpenMembership(false);
      await dao
        .connect(alice)
        .createProposal("Robotics Kits", "Arduino & sensor kits", dave.address, ethers.parseEther("2"), 30);

      await expect(dao.connect(alice).vote(0, 1))
        .to.emit(dao, "VoteCast")
        .withArgs(0, alice.address, 1);
      await expect(dao.connect(bob).vote(0, 0))
        .to.emit(dao, "VoteCast")
        .withArgs(0, bob.address, 0);
      await expect(dao.connect(owner).vote(0, 2))
        .to.emit(dao, "VoteCast")
        .withArgs(0, owner.address, 2);

      const proposal = await dao.getProposal(0);
      expect(proposal.votesFor).to.equal(1n);
      expect(proposal.votesAgainst).to.equal(1n);
      expect(proposal.votesAbstain).to.equal(1n);
      expect(await dao.hasVoted(0, alice.address)).to.equal(true);
      expect(await dao.voteChoice(0, owner.address)).to.equal(2n);

      await expect(dao.connect(alice).vote(0, 1)).to.be.revertedWithCustomError(dao, "AlreadyVoted");
      await expect(dao.connect(outsider).vote(0, 1)).to.be.revertedWithCustomError(dao, "NotMember");
      await expect(dao.connect(alice).vote(0, 3)).to.be.revertedWithCustomError(
        dao,
        "AlreadyVoted"
      );
    });

    it("rejects voting after deadline and invalid vote option", async function () {
      const { dao, alice, bob, dave, ethers, networkHelpers } = await fundedDaoWithMembersFixture();
      await dao
        .connect(alice)
        .createProposal("Quick Vote", "Short window", dave.address, ethers.parseEther("1"), 5);

      await expect(dao.connect(bob).vote(0, 3)).to.be.revertedWithCustomError(
        dao,
        "InvalidVoteOption"
      );

      await networkHelpers.time.increase(5 * 60 + 1);
      await expect(dao.connect(bob).vote(0, 1)).to.be.revertedWithCustomError(dao, "VotingClosed");
    });

    it("allows proposer or owner to cancel before execution", async function () {
      const { dao, alice, bob, dave, ethers } = await fundedDaoWithMembersFixture();
      await dao
        .connect(alice)
        .createProposal("Cancelable", "Test cancel", dave.address, ethers.parseEther("1"), 30);

      await expect(dao.connect(bob).cancelProposal(0)).to.be.revertedWithCustomError(
        dao,
        "UnauthorizedCancellation"
      );

      await expect(dao.connect(alice).cancelProposal(0))
        .to.emit(dao, "ProposalCanceled")
        .withArgs(0, alice.address);

      expect(await dao.getProposalState(0)).to.equal(4n); // Canceled
      await expect(dao.connect(bob).vote(0, 1)).to.be.revertedWithCustomError(
        dao,
        "ProposalAlreadyFinalized"
      );
    });
  });

  describe("Execution, Quorum, and Security", function () {
    it("fails when quorum (< 30% of members) is not met", async function () {
      const { dao, alice, dave, ethers, networkHelpers } = await fundedDaoWithMembersFixture();
      // memberCount = 4; 30% quorum requires at least 2 votes
      await dao
        .connect(alice)
        .createProposal("Low Turnout", "Only 1 vote", dave.address, ethers.parseEther("1"), 10);

      await dao.connect(alice).vote(0, 1); // 1/4 = 25% < 30%
      await networkHelpers.time.increase(10 * 60 + 1);

      expect(await dao.getProposalState(0)).to.equal(3n); // Defeated
      await expect(dao.connect(alice).executeProposal(0)).to.be.revertedWithCustomError(
        dao,
        "QuorumNotReached"
      );
    });

    it("fails when votesFor <= votesAgainst (tie or majority against)", async function () {
      const { dao, alice, bob, dave, ethers, networkHelpers } = await fundedDaoWithMembersFixture();
      await dao
        .connect(alice)
        .createProposal("Tied Vote", "1 for, 1 against", dave.address, ethers.parseEther("1"), 10);

      await dao.connect(alice).vote(0, 1);
      await dao.connect(bob).vote(0, 0);
      await networkHelpers.time.increase(10 * 60 + 1);

      expect(await dao.getProposalState(0)).to.equal(3n); // Defeated
      await expect(dao.connect(alice).executeProposal(0)).to.be.revertedWithCustomError(
        dao,
        "ProposalDefeated"
      );
    });

    it("executes approved proposal after deadline and pays recipient once", async function () {
      const { dao, owner, alice, bob, dave, outsider, ethers, networkHelpers } =
        await fundedDaoWithMembersFixture();
      const payout = ethers.parseEther("2.5");

      await dao
        .connect(alice)
        .createProposal("Hardware Lab", "Oscilloscopes & solder stations", dave.address, payout, 15);

      await dao.connect(alice).vote(0, 1); // For
      await dao.connect(bob).vote(0, 1); // For (2/4 = 50% >= 30% quorum)

      // Cannot execute before deadline
      await expect(dao.connect(owner).executeProposal(0)).to.be.revertedWithCustomError(
        dao,
        "VotingStillActive"
      );

      await networkHelpers.time.increase(15 * 60 + 1);
      expect(await dao.getProposalState(0)).to.equal(1n); // ReadyToExecute

      // Non-members cannot execute when openMembership is disabled
      await dao.connect(owner).setOpenMembership(false);
      await expect(dao.connect(outsider).executeProposal(0)).to.be.revertedWithCustomError(
        dao,
        "NotMember"
      );

      const recipientBefore = await ethers.provider.getBalance(dave.address);

      await expect(dao.connect(bob).executeProposal(0))
        .to.emit(dao, "ProposalExecuted")
        .withArgs(0, dave.address, payout);

      const recipientAfter = await ethers.provider.getBalance(dave.address);
      expect(recipientAfter - recipientBefore).to.equal(payout);
      expect(await dao.getTreasuryBalance()).to.equal(ethers.parseEther("7.5"));
      expect(await dao.totalFundsDisbursed()).to.equal(payout);
      expect(await dao.getProposalState(0)).to.equal(2n); // Executed

      // Prevent double execution
      await expect(dao.connect(owner).executeProposal(0)).to.be.revertedWithCustomError(
        dao,
        "ProposalAlreadyFinalized"
      );
    });

    it("blocks reentrancy attacks during proposal payout", async function () {
      const { dao, owner, alice, bob, ethers, networkHelpers } = await fundedDaoWithMembersFixture();

      const AttackerFactory = await ethers.getContractFactory("MockReentrantRecipient");
      const attacker = await AttackerFactory.deploy(await dao.getAddress());
      await attacker.waitForDeployment();
      const attackerAddress = await attacker.getAddress();

      // Add attacker as a member just in case it tries calling onlyMember executeProposal
      await dao.connect(owner).addMember(attackerAddress);

      const payout = ethers.parseEther("1");
      await dao
        .connect(alice)
        .createProposal("Security Test", "Reentrancy check", attackerAddress, payout, 10);

      await attacker.setTargetProposalId(0);
      await dao.connect(alice).vote(0, 1);
      await dao.connect(bob).vote(0, 1);
      await networkHelpers.time.increase(10 * 60 + 1);

      await expect(dao.connect(owner).executeProposal(0))
        .to.emit(dao, "ProposalExecuted")
        .withArgs(0, attackerAddress, payout);

      expect(await attacker.reentrySucceeded()).to.equal(false);
      expect(await ethers.provider.getBalance(attackerAddress)).to.equal(payout);
    });
  });
});
