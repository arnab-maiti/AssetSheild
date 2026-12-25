
import assert from "node:assert/strict";
import hre from "hardhat";

const { ethers } = await hre.network.create();

async function expectRevert(promise, expectedMessage) {
    let error;

    try {
        await promise;
    } catch (caughtError) {
        error = caughtError;
    }

    assert.ok(error, "Expected transaction to revert");

    const message = [
        error.message,
        error.shortMessage,
        error.info?.error?.message,
    ]
        .filter(Boolean)
        .join(" ");

    assert.ok(
        message.includes(expectedMessage),
        `Expected "${expectedMessage}" in error, received: ${message}`
    );
}

describe("RevocationRegistry", function () {
    let owner;
    let backend;
    let issuer;
    let unauthorized;
    let asset;
    let registry;

    const evidenceHash = ethers.keccak256(
        ethers.toUtf8Bytes("revocation-evidence-001")
    );

    beforeEach(async function () {
        [owner, backend, issuer, unauthorized] =
            await ethers.getSigners();

        const Asset = await ethers.getContractFactory("Asset");
        asset = await Asset.deploy(owner.address);
        await asset.waitForDeployment();

        await asset.safeMint(issuer.address, "ipfs://test-metadata");

        const Registry =
            await ethers.getContractFactory("RevocationRegistry");

        registry = await Registry.deploy(owner.address);
        await registry.waitForDeployment();
    });

    describe("Deployment", function () {
        it("should set the owner and authorize the owner", async function () {
            assert.equal(await registry.owner(), owner.address);
            assert.equal(
                await registry.authorizedRevokers(owner.address),
                true
            );
        });

        it("should reject deploying with the zero address as owner", async function () {
            const Registry =
                await ethers.getContractFactory("RevocationRegistry");

            await expectRevert(
                Registry.deploy(ethers.ZeroAddress),
                "OwnableInvalidOwner"
            );
        });
    });

    describe("Revoker management", function () {
        it("should allow owner to add a revoker", async function () {
            await registry.addRevoker(backend.address);

            assert.equal(
                await registry.authorizedRevokers(backend.address),
                true
            );
        });

        it("should reject adding a zero-address revoker", async function () {
            await expectRevert(
                registry.addRevoker(ethers.ZeroAddress),
                "Invalid revoker"
            );
        });

        it("should reject adding a revoker by unauthorized user", async function () {
            await expectRevert(
                registry.connect(unauthorized).addRevoker(backend.address),
                "OwnableUnauthorizedAccount"
            );
        });

        it("should reject duplicate revokers", async function () {
            await registry.addRevoker(backend.address);

            await expectRevert(
                registry.addRevoker(backend.address),
                "Already authorized"
            );
        });

        it("should allow owner to remove a revoker", async function () {
            await registry.addRevoker(backend.address);
            await registry.removeRevoker(backend.address);

            assert.equal(
                await registry.authorizedRevokers(backend.address),
                false
            );
        });

        it("should prevent removing the owner", async function () {
            await expectRevert(
                registry.removeRevoker(owner.address),
                "Cannot remove owner"
            );
        });

        it("should reject removing a non-authorized revoker", async function () {
            await expectRevert(
                registry.removeRevoker(backend.address),
                "Not authorized"
            );
        });

        it("should reject revoking after a revoker is removed", async function () {
            await registry.addRevoker(backend.address);
            await registry.removeRevoker(backend.address);

            await expectRevert(
                registry.connect(backend).revoke(
                    asset.target,
                    1n,
                    evidenceHash
                ),
                "Not authorized to revoke"
            );
        });
    });

    describe("Revocation", function () {
        it("should revoke an existing NFT", async function () {
            await registry.revoke(
                asset.target,
                1n,
                evidenceHash
            );

            assert.equal(
                await registry.isRevoked(asset.target, 1n),
                true
            );
        });

        it("should store the revocation evidence and actor", async function () {
            await registry.revoke(
                asset.target,
                1n,
                evidenceHash
            );

            const record = await registry.revocations(
                asset.target,
                1n
            );

            assert.equal(record.revoked, true);
            assert.equal(record.revokedBy, owner.address);
            assert.equal(record.evidenceHash, evidenceHash);
            assert.ok(record.revokedAt > 0n);
        });

        it("should allow an authorized backend revoker", async function () {
            await registry.addRevoker(backend.address);

            await registry.connect(backend).revoke(
                asset.target,
                1n,
                evidenceHash
            );

            assert.equal(
                await registry.isRevoked(asset.target, 1n),
                true
            );
        });

        it("should reject an unauthorized revoker", async function () {
            await expectRevert(
                registry.connect(unauthorized).revoke(
                    asset.target,
                    1n,
                    evidenceHash
                ),
                "Not authorized to revoke"
            );
        });

        it("should reject a zero evidence hash", async function () {
            await expectRevert(
                registry.revoke(
                    asset.target,
                    1n,
                    ethers.ZeroHash
                ),
                "Evidence hash required"
            );
        });

        it("should reject a non-existent NFT", async function () {
            await expectRevert(
                registry.revoke(
                    asset.target,
                    999n,
                    evidenceHash
                ),
                "Asset token does not exist"
            );
        });

        it("should emit AssetRevoked with expected arguments", async function () {
            const tx = await registry.revoke(
                asset.target,
                1n,
                evidenceHash
            );
            const receipt = await tx.wait();
            const block = await ethers.provider.getBlock(receipt.blockNumber);
            const record = await registry.revocations(asset.target, 1n);

            const event = receipt.logs
                .map((log) => {
                    try {
                        return registry.interface.parseLog(log);
                    } catch {
                        return null;
                    }
                })
                .find((parsed) => parsed?.name === "AssetRevoked");

            assert.ok(event, "AssetRevoked event should be emitted");
            assert.equal(event.args.assetContract, asset.target);
            assert.equal(event.args.tokenId, 1n);
            assert.equal(event.args.evidenceHash, evidenceHash);
            assert.equal(event.args.revokedBy, owner.address);
            assert.equal(event.args.revokedAt, BigInt(block.timestamp));
            assert.equal(record.revokedAt, BigInt(block.timestamp));
        });

        it("should reject a zero asset contract address", async function () {
            await expectRevert(
                registry.revoke(
                    ethers.ZeroAddress,
                    1n,
                    evidenceHash
                ),
                "Invalid asset contract"
            );
        });

        it("should reject a non-contract address", async function () {
            await expectRevert(
                registry.revoke(
                    unauthorized.address,
                    1n,
                    evidenceHash
                ),
                "Contract does not exist"
            );
        });

        it("should reject a contract that does not implement ownerOf", async function () {
            await expectRevert(
                registry.revoke(
                    registry.target,
                    1n,
                    evidenceHash
                ),
                "Asset token does not exist"
            );
        });

        it("should reject duplicate revocation", async function () {
            await registry.revoke(
                asset.target,
                1n,
                evidenceHash
            );

            await expectRevert(
                registry.revoke(
                    asset.target,
                    1n,
                    evidenceHash
                ),
                "Asset already revoked"
            );
        });

        it("should keep revocation records permanent and unchanged", async function () {
            await registry.addRevoker(backend.address);

            await registry.revoke(
                asset.target,
                1n,
                evidenceHash
            );

            const originalRecord = await registry.revocations(
                asset.target,
                1n
            );

            const alternateEvidenceHash = ethers.keccak256(
                ethers.toUtf8Bytes("revocation-evidence-002")
            );

            await expectRevert(
                registry.connect(backend).revoke(
                    asset.target,
                    1n,
                    alternateEvidenceHash
                ),
                "Asset already revoked"
            );

            const currentRecord = await registry.revocations(
                asset.target,
                1n
            );

            assert.equal(currentRecord.revoked, true);
            assert.equal(currentRecord.revokedAt, originalRecord.revokedAt);
            assert.equal(currentRecord.revokedBy, owner.address);
            assert.equal(currentRecord.evidenceHash, evidenceHash);
        });

        it("should keep separate records for different NFT contracts", async function () {
            const Asset = await ethers.getContractFactory("Asset");
            const secondAsset = await Asset.deploy(owner.address);
            await secondAsset.waitForDeployment();

            await secondAsset.safeMint(
                issuer.address,
                "ipfs://second-asset"
            );

            await registry.revoke(
                asset.target,
                1n,
                evidenceHash
            );

            assert.equal(
                await registry.isRevoked(asset.target, 1n),
                true
            );

            assert.equal(
                await registry.isRevoked(secondAsset.target, 1n),
                false
            );

            const secondEvidenceHash = ethers.keccak256(
                ethers.toUtf8Bytes("revocation-evidence-second-contract")
            );

            await registry.addRevoker(backend.address);
            await registry.connect(backend).revoke(
                secondAsset.target,
                1n,
                secondEvidenceHash
            );

            const firstRecord = await registry.revocations(asset.target, 1n);
            const secondRecord = await registry.revocations(
                secondAsset.target,
                1n
            );

            assert.equal(firstRecord.evidenceHash, evidenceHash);
            assert.equal(firstRecord.revokedBy, owner.address);
            assert.equal(secondRecord.evidenceHash, secondEvidenceHash);
            assert.equal(secondRecord.revokedBy, backend.address);
        });
    });
    it("should authorize the new owner after ownership transfer", async function () {
    await registry.transferOwnership(backend.address);

    assert.equal(await registry.owner(), backend.address);

    assert.equal(
        await registry.authorizedRevokers(backend.address),
        true
    );
});
    describe("Ownership safety", function () {
        it("should prevent ownership renunciation", async function () {
            await expectRevert(
                registry.renounceOwnership(),
                "Ownership renunciation disabled"
            );
        });

        it("should allow the new owner to revoke an asset after transfer", async function () {
            await registry.transferOwnership(backend.address);

            await registry.connect(backend).revoke(
                asset.target,
                1n,
                evidenceHash
            );

            const record = await registry.revocations(asset.target, 1n);
            assert.equal(record.revoked, true);
            assert.equal(record.revokedBy, backend.address);
            assert.equal(record.evidenceHash, evidenceHash);
        });

        it("should keep old owner authorization explicit and removable after transfer", async function () {
            await registry.transferOwnership(backend.address);

            assert.equal(
                await registry.authorizedRevokers(owner.address),
                true
            );

            await registry.connect(backend).removeRevoker(owner.address);

            assert.equal(
                await registry.authorizedRevokers(owner.address),
                false
            );
        });

        it("should reject ownership transfer to the zero address", async function () {
            await expectRevert(
                registry.transferOwnership(ethers.ZeroAddress),
                "OwnableInvalidOwner"
            );
        });

        it("should reject ownership transfer by a non-owner", async function () {
            await expectRevert(
                registry.connect(unauthorized).transferOwnership(backend.address),
                "OwnableUnauthorizedAccount"
            );
        });

        it("should not emit duplicate RevokerAdded when transferring to an authorized revoker", async function () {
            await registry.addRevoker(backend.address);

            const tx = await registry.transferOwnership(backend.address);
            const receipt = await tx.wait();

            const revokerAddedEvents = receipt.logs
                .map((log) => {
                    try {
                        return registry.interface.parseLog(log);
                    } catch {
                        return null;
                    }
                })
                .filter((parsed) => parsed?.name === "RevokerAdded");

            assert.equal(revokerAddedEvents.length, 0);
            assert.equal(await registry.owner(), backend.address);
            assert.equal(
                await registry.authorizedRevokers(backend.address),
                true
            );
        });
    });
});
