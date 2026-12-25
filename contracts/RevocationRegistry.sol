// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";

contract RevocationRegistry is Ownable {
    struct Revocation {
        bool revoked;
        uint64 revokedAt;
        address revokedBy;
        bytes32 evidenceHash;
    }

    mapping(address => mapping(uint256 => Revocation))
        public revocations;

    mapping(address => bool) public authorizedRevokers;

    event RevokerAdded(address indexed revoker);
    event RevokerRemoved(address indexed revoker);

    event AssetRevoked(
        address indexed assetContract,
        uint256 indexed tokenId,
        bytes32 evidenceHash,
        address indexed revokedBy,
        uint64 revokedAt
    );

    modifier onlyAuthorizedRevoker() {
        require(
            authorizedRevokers[msg.sender],
            "Not authorized to revoke"
        );
        _;
    }

    constructor(address initialOwner) Ownable(initialOwner) {
        authorizedRevokers[initialOwner] = true;
        emit RevokerAdded(initialOwner);
    }

    function addRevoker(address revoker) external onlyOwner {
        require(revoker != address(0), "Invalid revoker");
        require(!authorizedRevokers[revoker], "Already authorized");

        authorizedRevokers[revoker] = true;

        emit RevokerAdded(revoker);
    }

    function removeRevoker(address revoker) external onlyOwner {
        require(revoker != owner(), "Cannot remove owner");
        require(authorizedRevokers[revoker], "Not authorized");

        authorizedRevokers[revoker] = false;

        emit RevokerRemoved(revoker);
    }

    function revoke(
        address assetContract,
        uint256 tokenId,
        bytes32 evidenceHash
    ) external onlyAuthorizedRevoker {
        require(assetContract != address(0), "Invalid asset contract");
        require(assetContract.code.length > 0, "Contract does not exist");
        require(evidenceHash != bytes32(0), "Evidence hash required");

        Revocation storage record = revocations[assetContract][tokenId];
        require(!record.revoked, "Asset already revoked");

        // Ensure that the referenced NFT actually exists.
        try IERC721(assetContract).ownerOf(tokenId) returns (
            address tokenOwner
        ) {
            require(tokenOwner != address(0), "Invalid token owner");
        } catch {
            revert("Asset token does not exist");
        }

        uint64 timestamp = uint64(block.timestamp);

        record.revoked = true;
        record.revokedAt = timestamp;
        record.revokedBy = msg.sender;
        record.evidenceHash = evidenceHash;

        emit AssetRevoked(
            assetContract,
            tokenId,
            evidenceHash,
            msg.sender,
            timestamp
        );
    }

    function isRevoked(
        address assetContract,
        uint256 tokenId
    ) external view returns (bool) {
        return revocations[assetContract][tokenId].revoked;
    }
    function transferOwnership(
        address newOwner
    ) public override onlyOwner {
        super.transferOwnership(newOwner);

        if (!authorizedRevokers[newOwner]) {
            authorizedRevokers[newOwner] = true;
            emit RevokerAdded(newOwner);
        }
    }
    function renounceOwnership() public pure override {
        revert("Ownership renunciation disabled");
    }
}
