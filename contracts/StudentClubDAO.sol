// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title StudentClubDAO
 * @notice Decentralized treasury & governance contract for a student club.
 * @dev Enforces 1-member-1-vote governance, on-chain ETH treasury custody,
 *      30% quorum participation, simple majority approval (votesFor > votesAgainst),
 *      and reentrancy-protected payout execution.
 */
contract StudentClubDAO is Ownable, ReentrancyGuard {
    /// @notice Minimum percentage of total club members required to vote for quorum (30%).
    uint256 public constant QUORUM_PERCENTAGE = 30;

    /// @notice Vote support constants matching Governor-style conventions.
    uint8 public constant VOTE_AGAINST = 0;
    uint8 public constant VOTE_FOR = 1;
    uint8 public constant VOTE_ABSTAIN = 2;

    enum ProposalState {
        Active,
        ReadyToExecute,
        Executed,
        Defeated,
        Canceled
    }

    struct Proposal {
        uint256 id;
        address proposer;
        string title;
        string description;
        address payable recipient;
        uint256 amount;
        uint256 votesFor;
        uint256 votesAgainst;
        uint256 votesAbstain;
        uint256 deadline;
        bool executed;
        bool canceled;
    }

    // Custom errors for gas-efficient reverts and clear diagnostics
    error NotMember();
    error InvalidAddress();
    error InvalidAmount();
    error EmptyTitle();
    error InvalidDuration();
    error AlreadyMember();
    error CannotRemoveOwner();
    error InsufficientTreasury();
    error InvalidProposal();
    error VotingClosed();
    error VotingStillActive();
    error AlreadyVoted();
    error InvalidVoteOption();
    error ProposalAlreadyFinalized();
    error QuorumNotReached();
    error ProposalDefeated();
    error UnauthorizedCancellation();
    error TransferFailed();

    // Events
    event MemberAdded(address indexed member);
    event MemberRemoved(address indexed member);
    event FundsDeposited(address indexed sender, uint256 amount, uint256 newBalance);
    event ProposalCreated(
        uint256 indexed proposalId,
        address indexed proposer,
        string title,
        address indexed recipient,
        uint256 amount,
        uint256 deadline
    );
    event VoteCast(uint256 indexed proposalId, address indexed voter, uint8 support);
    event ProposalExecuted(uint256 indexed proposalId, address indexed recipient, uint256 amount);
    event ProposalCanceled(uint256 indexed proposalId, address indexed canceledBy);
    event OpenMembershipUpdated(bool enabled);

    // Membership state (1-Member-1-Vote)
    bool public openMembership = true;
    mapping(address => bool) public isMember;
    uint256 public memberCount;
    address[] private memberList;
    mapping(address => uint256) private memberIndexPlusOne;

    // Treasury & proposal state
    uint256 public totalFundsDisbursed;
    Proposal[] private proposals;
    mapping(uint256 => mapping(address => bool)) public hasVoted;
    mapping(uint256 => mapping(address => uint8)) public voteChoice;

    modifier onlyMember() {
        if (!isMember[msg.sender]) {
            if (!openMembership) revert NotMember();
            _addMember(msg.sender);
        }
        _;
    }

    /**
     * @notice Initializes the DAO with the deployer as owner and founding verified member.
     * @dev Ownable(msg.sender) invokes _transferOwnership(msg.sender), which registers the deployer as a member.
     */
    constructor() Ownable(msg.sender) {}

    // -------------------------------------------------------------------------
    // Membership Management
    // -------------------------------------------------------------------------

    /**
     * @notice Adds a single verified student club member.
     * @param account Wallet address of the member to onboard.
     */
    function addMember(address account) external onlyOwner {
        _addMember(account);
    }

    /**
     * @notice Enables or disables automatic membership for any connected wallet.
     * @param enabled When true, any wallet interacting with governance auto-enrolls as a member.
     */
    function setOpenMembership(bool enabled) external onlyOwner {
        openMembership = enabled;
        emit OpenMembershipUpdated(enabled);
    }

    /**
     * @notice Lets any wallet register itself as a verified member when openMembership is enabled.
     */
    function joinClub() external {
        if (!openMembership) revert NotMember();
        if (!isMember[msg.sender]) {
            _addMember(msg.sender);
        }
    }

    /**
     * @notice Batch-onboards multiple verified club members in one transaction.
     * @dev Skips addresses that are already members; reverts if any address is zero.
     * @param accounts Array of member wallet addresses to add.
     */
    function batchAddMembers(address[] calldata accounts) external onlyOwner {
        uint256 len = accounts.length;
        for (uint256 i = 0; i < len; ) {
            address account = accounts[i];
            if (account == address(0)) revert InvalidAddress();
            if (!isMember[account]) {
                _addMember(account);
            }
            unchecked {
                ++i;
            }
        }
    }

    /**
     * @notice Removes a member from the club roster.
     * @param account Wallet address of the member to remove.
     */
    function removeMember(address account) external onlyOwner {
        if (!isMember[account]) revert NotMember();
        if (account == owner()) revert CannotRemoveOwner();

        isMember[account] = false;
        unchecked {
            --memberCount;
        }

        uint256 index = memberIndexPlusOne[account] - 1;
        address lastMember = memberList[memberList.length - 1];
        memberList[index] = lastMember;
        memberIndexPlusOne[lastMember] = index + 1;
        memberList.pop();
        delete memberIndexPlusOne[account];

        emit MemberRemoved(account);
    }

    function _addMember(address account) internal {
        if (account == address(0)) revert InvalidAddress();
        if (isMember[account]) revert AlreadyMember();

        isMember[account] = true;
        unchecked {
            ++memberCount;
        }
        memberList.push(account);
        memberIndexPlusOne[account] = memberList.length;

        emit MemberAdded(account);
    }

    /**
     * @dev Ensures a new contract owner is automatically registered as a verified member.
     */
    function _transferOwnership(address newOwner) internal override {
        super._transferOwnership(newOwner);
        if (newOwner != address(0) && !isMember[newOwner]) {
            _addMember(newOwner);
        }
    }

    // -------------------------------------------------------------------------
    // Treasury Vault
    // -------------------------------------------------------------------------

    /**
     * @notice Allows anyone (club members, alumni, or sponsors) to deposit ETH into the treasury.
     */
    function deposit() public payable {
        if (msg.value == 0) revert InvalidAmount();
        emit FundsDeposited(msg.sender, msg.value, address(this).balance);
    }

    /**
     * @notice Accepts direct ETH transfers and emits the treasury deposit event.
     */
    receive() external payable {
        if (msg.value == 0) revert InvalidAmount();
        emit FundsDeposited(msg.sender, msg.value, address(this).balance);
    }

    /**
     * @notice Returns the real-time native ETH balance held by the DAO treasury.
     */
    function getTreasuryBalance() external view returns (uint256) {
        return address(this).balance;
    }

    // -------------------------------------------------------------------------
    // Proposal Lifecycle
    // -------------------------------------------------------------------------

    /**
     * @notice Submits a new club expense proposal for member voting.
     * @param title Short headline of the proposal.
     * @param description Category and rationale for the expense.
     * @param recipient Payable address receiving funds if approved.
     * @param amount Requested payout in wei (must not exceed current treasury balance).
     * @param durationInMinutes Voting window duration in minutes.
     * @return proposalId The index ID of the newly created proposal.
     */
    function createProposal(
        string calldata title,
        string calldata description,
        address payable recipient,
        uint256 amount,
        uint256 durationInMinutes
    ) external onlyMember returns (uint256 proposalId) {
        if (bytes(title).length == 0) revert EmptyTitle();
        if (recipient == address(0)) revert InvalidAddress();
        if (amount == 0) revert InvalidAmount();
        if (amount > address(this).balance) revert InsufficientTreasury();
        if (durationInMinutes == 0) revert InvalidDuration();

        proposalId = proposals.length;
        uint256 deadline = block.timestamp + (durationInMinutes * 1 minutes);

        proposals.push(
            Proposal({
                id: proposalId,
                proposer: msg.sender,
                title: title,
                description: description,
                recipient: recipient,
                amount: amount,
                votesFor: 0,
                votesAgainst: 0,
                votesAbstain: 0,
                deadline: deadline,
                executed: false,
                canceled: false
            })
        );

        emit ProposalCreated(proposalId, msg.sender, title, recipient, amount, deadline);
    }

    /**
     * @notice Casts a single 1-member-1-vote ballot on an active proposal.
     * @param proposalId ID of the proposal.
     * @param support 0 = Against, 1 = For, 2 = Abstain.
     */
    function vote(uint256 proposalId, uint8 support) external onlyMember {
        if (proposalId >= proposals.length) revert InvalidProposal();
        Proposal storage proposal = proposals[proposalId];

        if (proposal.canceled || proposal.executed) revert ProposalAlreadyFinalized();
        if (block.timestamp >= proposal.deadline) revert VotingClosed();
        if (hasVoted[proposalId][msg.sender]) revert AlreadyVoted();
        if (support > VOTE_ABSTAIN) revert InvalidVoteOption();

        hasVoted[proposalId][msg.sender] = true;
        voteChoice[proposalId][msg.sender] = support;

        if (support == VOTE_FOR) {
            unchecked {
                ++proposal.votesFor;
            }
        } else if (support == VOTE_AGAINST) {
            unchecked {
                ++proposal.votesAgainst;
            }
        } else {
            unchecked {
                ++proposal.votesAbstain;
            }
        }

        emit VoteCast(proposalId, msg.sender, support);
    }

    /**
     * @notice Cancels an active proposal before execution (only proposer or owner).
     * @param proposalId ID of the proposal to cancel.
     */
    function cancelProposal(uint256 proposalId) external {
        if (proposalId >= proposals.length) revert InvalidProposal();
        Proposal storage proposal = proposals[proposalId];

        if (msg.sender != proposal.proposer && msg.sender != owner()) {
            revert UnauthorizedCancellation();
        }
        if (proposal.executed || proposal.canceled) revert ProposalAlreadyFinalized();

        proposal.canceled = true;
        emit ProposalCanceled(proposalId, msg.sender);
    }

    /**
     * @notice Executes an approved proposal after its voting deadline passes.
     * @dev Requires quorum (>= 30% of memberCount participated) and votesFor > votesAgainst.
     *      Protected against reentrancy via ReentrancyGuard and Checks-Effects-Interactions.
     * @param proposalId ID of the proposal to execute.
     */
    function executeProposal(uint256 proposalId) external onlyMember nonReentrant {
        if (proposalId >= proposals.length) revert InvalidProposal();
        Proposal storage proposal = proposals[proposalId];

        if (proposal.executed || proposal.canceled) revert ProposalAlreadyFinalized();
        if (block.timestamp < proposal.deadline) revert VotingStillActive();

        uint256 totalVotes = proposal.votesFor + proposal.votesAgainst + proposal.votesAbstain;
        if (totalVotes * 100 < memberCount * QUORUM_PERCENTAGE) {
            revert QuorumNotReached();
        }
        if (proposal.votesFor <= proposal.votesAgainst) {
            revert ProposalDefeated();
        }
        if (address(this).balance < proposal.amount) {
            revert InsufficientTreasury();
        }

        proposal.executed = true;
        totalFundsDisbursed += proposal.amount;

        (bool success, ) = proposal.recipient.call{value: proposal.amount}("");
        if (!success) revert TransferFailed();

        emit ProposalExecuted(proposalId, proposal.recipient, proposal.amount);
    }

    // -------------------------------------------------------------------------
    // View Helpers
    // -------------------------------------------------------------------------

    function proposalCount() external view returns (uint256) {
        return proposals.length;
    }

    function getProposal(uint256 proposalId) external view returns (Proposal memory) {
        if (proposalId >= proposals.length) revert InvalidProposal();
        return proposals[proposalId];
    }

    function getAllProposals() external view returns (Proposal[] memory) {
        return proposals;
    }

    function getMembers() external view returns (address[] memory) {
        return memberList;
    }

    /**
     * @notice Returns the rounded-up number of member votes needed for 30% quorum.
     */
    function getQuorumRequired() public view returns (uint256) {
        return (memberCount * QUORUM_PERCENTAGE + 99) / 100;
    }

    /**
     * @notice Computes the current lifecycle state of a proposal.
     */
    function getProposalState(uint256 proposalId) external view returns (ProposalState) {
        if (proposalId >= proposals.length) revert InvalidProposal();
        Proposal storage p = proposals[proposalId];

        if (p.canceled) return ProposalState.Canceled;
        if (p.executed) return ProposalState.Executed;
        if (block.timestamp < p.deadline) return ProposalState.Active;

        uint256 totalVotes = p.votesFor + p.votesAgainst + p.votesAbstain;
        bool quorumMet = totalVotes * 100 >= memberCount * QUORUM_PERCENTAGE;
        if (quorumMet && p.votesFor > p.votesAgainst) {
            return ProposalState.ReadyToExecute;
        }
        return ProposalState.Defeated;
    }
}
