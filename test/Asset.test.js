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

describe("Asset NFT Contract", function () {
    let asset;
    let owner;
    let issuer;
    let recipient;
    let unauthorized;

    const metadataURI = "ipfs://assetshield-test-metadata";

    beforeEach(async function () {
        [owner, issuer, recipient, unauthorized] =
            await ethers.getSigners();

        const Asset = await ethers.getContractFactory("Asset");

        asset = await Asset.deploy(owner.address);

        await asset.waitForDeployment();
    });

    describe("Deployment", function () {
        it("should set the correct contract name and symbol", async function () {
            assert.equal(await asset.name(), "Asset");
            assert.equal(await asset.symbol(), "AST");
        });

        it("should set the initial owner correctly", async function () {
            assert.equal(await asset.owner(), owner.address);
        });

        it("should authorize the initial owner as a minter", async function () {
            assert.equal(
                await asset.authorizedMinters(owner.address),
                true
            );
        });
    });

    describe("Minter Access Control", function () {
        it("should allow the owner to add an authorized minter", async function () {
            await asset.addMinter(issuer.address);

            assert.equal(
                await asset.authorizedMinters(issuer.address),
                true
            );
        });

        it("should reject adding a minter by a non-owner", async function () {
            await expectRevert(
                asset.connect(unauthorized).addMinter(issuer.address),
                "OwnableUnauthorizedAccount"
            );
        });

        it("should reject adding the zero address", async function () {
            await expectRevert(
                asset.addMinter(ethers.ZeroAddress),
                "Invalid address"
            );
        });

        it("should reject adding an already authorized minter", async function () {
            await expectRevert(
                asset.addMinter(owner.address),
                "Already a minter"
            );
        });

        it("should allow the owner to remove a minter", async function () {
            await asset.addMinter(issuer.address);
            await asset.removeMinter(issuer.address);

            assert.equal(
                await asset.authorizedMinters(issuer.address),
                false
            );
        });

        it("should reject removing a non-authorized minter", async function () {
            await expectRevert(
                asset.removeMinter(issuer.address),
                "Not a minter"
            );
        });
    });

    describe("NFT Minting", function () {
        it("should mint an NFT with the correct owner and metadata URI", async function () {
            const tx = await asset.safeMint(
                recipient.address,
                metadataURI
            );

            const receipt = await tx.wait();

            assert.equal(await asset.ownerOf(1n), recipient.address);
            assert.equal(await asset.tokenURI(1n), metadataURI);

            const event = receipt.logs
                .map((log) => {
                    try {
                        return asset.interface.parseLog(log);
                    } catch {
                        return null;
                    }
                })
                .find((parsed) => parsed?.name === "AssetMinted");

            assert.ok(event, "AssetMinted event should be emitted");
            assert.equal(event.args.tokenId, 1n);
            assert.equal(event.args.to, recipient.address);
            assert.equal(event.args.uri, metadataURI);
        });

        it("should reject minting by an unauthorized address", async function () {
            await expectRevert(
                asset.connect(unauthorized).safeMint.staticCall(
                    recipient.address,
                    metadataURI
                ),
                "Not Authorized"
            );
        });

        it("should allow an authorized minter to mint", async function () {
            await asset.addMinter(issuer.address);

            await asset.connect(issuer).safeMint(
                recipient.address,
                metadataURI
            );

            assert.equal(await asset.ownerOf(1n), recipient.address);
        });

        it("should reject minting to the zero address", async function () {
            await expectRevert(
                asset.safeMint.staticCall(
                    ethers.ZeroAddress,
                    metadataURI
                ),
                "Invalid address"
            );
        });

        it("should reject an empty metadata URI", async function () {
            await expectRevert(
                asset.safeMint.staticCall(recipient.address, ""),
                "URI required"
            );
        });

        it("should increment token IDs for consecutive mints", async function () {
            await asset.safeMint(recipient.address, metadataURI);
            await asset.safeMint(issuer.address, metadataURI);

            assert.equal(await asset.ownerOf(1n), recipient.address);
            assert.equal(await asset.ownerOf(2n), issuer.address);
        });
    });

    describe("Soulbound NFT Security", function () {
        beforeEach(async function () {
            await asset.safeMint(owner.address, metadataURI);
        });

        it("should reject transferFrom", async function () {
            await expectRevert(
                asset.transferFrom.staticCall(
                    owner.address,
                    recipient.address,
                    1n
                ),
                "Soulbound: Transfers not allowed"
            );
        });

        it("should reject safeTransferFrom", async function () {
            await expectRevert(
                asset[
                    "safeTransferFrom(address,address,uint256)"
                ].staticCall(
                    owner.address,
                    recipient.address,
                    1n
                ),
                "Soulbound: Transfers not allowed"
            );
        });

        it("should preserve NFT ownership after a rejected transfer", async function () {
            await expectRevert(
                asset.transferFrom.staticCall(
                    owner.address,
                    recipient.address,
                    1n
                ),
                "Soulbound: Transfers not allowed"
            );

            assert.equal(await asset.ownerOf(1n), owner.address);
        });
    });
});