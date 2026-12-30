// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IStudentClubDAO {
    function executeProposal(uint256 proposalId) external;
}

/**
 * @title MockReentrantRecipient
 * @notice Test helper contract that attempts to re-enter StudentClubDAO.executeProposal
 *         upon receiving ETH to verify ReentrancyGuard protection.
 */
contract MockReentrantRecipient {
    IStudentClubDAO public immutable dao;
    uint256 public targetProposalId;
    bool public reentrySucceeded;

    constructor(address daoAddress) {
        dao = IStudentClubDAO(daoAddress);
    }

    function setTargetProposalId(uint256 proposalId) external {
        targetProposalId = proposalId;
    }

    receive() external payable {
        try dao.executeProposal(targetProposalId) {
            reentrySucceeded = true;
        } catch {
            reentrySucceeded = false;
        }
    }
}
