import { fireEvent, render, screen } from "@testing-library/react-native";

import * as organizationsApi from "@/features/organizations/api";
import type { OrganizationView } from "@/features/organizations/types";
import * as photoPicker from "@/features/plantings/photo-picker";

import * as api from "./api";
import { BoardScreen } from "./board-screen";
import { EditPostScreen, NewPostScreen } from "./composer-screen";
import { PostScreen } from "./post-screen";
import type { DiscussionPost, DiscussionReply } from "./types";

jest.mock("./api");
jest.mock("@/features/organizations/api");
jest.mock("@/features/plantings/photo-picker");
const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, replace: jest.fn(), canGoBack: () => true }),
  useFocusEffect: () => {},
}));

const getOrganization = jest.mocked(organizationsApi.getOrganization);
const listPosts = jest.mocked(api.listPosts);
const getPost = jest.mocked(api.getPost);
const listReplies = jest.mocked(api.listReplies);
const createPost = jest.mocked(api.createPost);
const updatePost = jest.mocked(api.updatePost);
const deletePost = jest.mocked(api.deletePost);
const createReply = jest.mocked(api.createReply);
const uploadDiscussionPhoto = jest.mocked(api.uploadDiscussionPhoto);
const choosePhotos = jest.mocked(photoPicker.choosePhotos);

function organization(capabilities: string[]): OrganizationView {
  return {
    id: "o-1",
    name: "Eggs",
    description: null,
    organizationType: "educational",
    isPublic: false,
    memberLimit: null,
    color: null,
    ownerUserId: "u-9",
    createdByUserId: "u-9",
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    memberCount: 3,
    isOwner: false,
    role: { id: "r-1", name: "Contributor" },
    capabilities,
    bannerUrl: null,
    logoUrl: null,
  };
}

function reply(overrides: Partial<DiscussionReply> = {}): DiscussionReply {
  return {
    id: "r-1",
    postId: "p-1",
    author: { userId: "u-2", firstName: "Sam", lastName: "Ortiz" },
    body: "Nice work!",
    createdAt: "2026-12-01T10:00:00.000Z",
    editedAt: null,
    actions: [],
    ...overrides,
  };
}

function post(overrides: Partial<DiscussionPost> = {}): DiscussionPost {
  return {
    id: "p-1",
    organizationId: "o-1",
    author: { userId: "u-1", firstName: "Ana", lastName: "Lee" },
    body: "The tomatoes are flowering!",
    createdAt: "2026-12-01T09:00:00.000Z",
    editedAt: null,
    photos: [],
    links: [],
    replyCount: 0,
    latestReply: null,
    actions: [],
    ...overrides,
  };
}

const page = <T,>(items: T[]) => ({ items, nextCursor: null });

beforeEach(() => {
  jest.clearAllMocks();
  getOrganization.mockResolvedValue(organization(["view", "post_discussion"]));
  listPosts.mockResolvedValue(page([post()]));
  getPost.mockResolvedValue(post());
  listReplies.mockResolvedValue(page([]));
});

describe("BoardScreen", () => {
  it("offers the New post button to people who can post, and opens the composer from it", async () => {
    await render(<BoardScreen organizationId="o-1" />);

    await fireEvent.press(await screen.findByRole("button", { name: "New post" }));
    expect(mockPush).toHaveBeenCalledWith("/organizations/o-1/discussion/new");
  });

  it("doesn't offer it to Viewers, who only read", async () => {
    getOrganization.mockResolvedValue(organization(["view"]));
    await render(<BoardScreen organizationId="o-1" />);

    expect(await screen.findByText("The tomatoes are flowering!")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "New post" })).toBeNull();
  });

  it("shows a post's author, Edited, its links, and a locked link without a name", async () => {
    listPosts.mockResolvedValue(
      page([
        post({
          editedAt: "2026-12-01T09:30:00.000Z",
          links: [
            {
              id: "l-1",
              kind: "harvest",
              locked: false,
              recordId: "h-1",
              plantingId: "pl-1",
              cropName: "Tomato",
              variety: "Roma",
              bedName: "Bed A",
              gardenName: "School garden",
              date: "2026-11-30T12:00:00.000Z",
              yieldQuantity: "2.5",
              yieldUnit: "kg",
            },
            { id: "l-2", kind: "planting", locked: true },
          ],
        }),
      ]),
    );
    await render(<BoardScreen organizationId="o-1" />);

    expect(await screen.findByText("Ana Lee")).toBeTruthy();
    expect(screen.getByText(/, edited$/)).toBeTruthy();
    expect(screen.getByText("Planting in a garden you can't see")).toBeTruthy();
    await fireEvent.press(
      screen.getByRole("link", { name: "Open Harvest of Tomato (Roma), 2.5 kg" }),
    );
    expect(mockPush).toHaveBeenCalledWith("/plantings/pl-1");
  });

  it("shows the reply count and the latest reply, and opens the post to reply", async () => {
    listPosts.mockResolvedValue(page([post({ replyCount: 3, latestReply: reply() })]));
    await render(<BoardScreen organizationId="o-1" />);

    expect(await screen.findByText("3 replies")).toBeTruthy();
    expect(screen.getByText("Nice work!")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Add a reply" }));
    expect(mockPush).toHaveBeenCalledWith("/discussion-posts/p-1");
  });

  it("offers only the actions the post allows", async () => {
    listPosts.mockResolvedValue(
      page([post(), post({ id: "p-2", body: "Mine", actions: ["delete"] })]),
    );
    await render(<BoardScreen organizationId="o-1" />);

    await screen.findByText("Mine");
    expect(screen.getAllByRole("button", { name: /^Options for / })).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "Options for Ana Lee's post" }));
    expect(screen.getByText("Delete post")).toBeTruthy();
    expect(screen.queryByText("Edit post")).toBeNull();
  });

  it("deletes a post only after confirming", async () => {
    listPosts.mockResolvedValue(page([post({ actions: ["edit", "delete"] })]));
    deletePost.mockResolvedValue(undefined);
    await render(<BoardScreen organizationId="o-1" />);

    await fireEvent.press(
      await screen.findByRole("button", { name: "Options for Ana Lee's post" }),
    );
    await fireEvent.press(screen.getByText("Delete post"));
    expect(deletePost).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete this post" }));

    expect(deletePost).toHaveBeenCalledWith("p-1");
    expect(await screen.findByText("Post deleted.")).toBeTruthy();
  });
});

describe("PostScreen", () => {
  it("lists the replies and posts a new one", async () => {
    listReplies.mockResolvedValue(page([reply()]));
    createReply.mockResolvedValue(reply({ id: "r-2", body: "Thanks!" }));
    await render(<PostScreen postId="p-1" />);

    expect(await screen.findByText("Nice work!")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Add a reply"), "  Thanks!  ");
    await fireEvent.press(screen.getByRole("button", { name: "Send reply" }));

    expect(createReply).toHaveBeenCalledWith("p-1", "Thanks!");
    expect(await screen.findByText("Thanks!")).toBeTruthy();
  });

  it("has no reply field for people who can't post", async () => {
    getOrganization.mockResolvedValue(organization(["view"]));
    await render(<PostScreen postId="p-1" />);

    expect(await screen.findByText("No replies yet.")).toBeTruthy();
    expect(screen.queryByLabelText("Add a reply")).toBeNull();
  });
});

describe("Composer", () => {
  it("needs text before posting", async () => {
    await render(<NewPostScreen organizationId="o-1" />);

    await fireEvent.press(screen.getByRole("button", { name: "Post" }));

    expect(screen.getByText("Write something to post.")).toBeTruthy();
    expect(createPost).not.toHaveBeenCalled();
  });

  it("uploads chosen photos and posts them with the text", async () => {
    choosePhotos.mockResolvedValue([
      { uri: "file:///a.jpg", filename: "a.jpg", mediaType: "image/jpeg", byteSize: 10 },
    ]);
    uploadDiscussionPhoto.mockResolvedValue("f-1");
    createPost.mockResolvedValue(post());
    await render(<NewPostScreen organizationId="o-1" />);

    await fireEvent.changeText(screen.getByLabelText("Post"), "Look at this");
    await fireEvent.press(screen.getByRole("button", { name: "Choose photos" }));
    await fireEvent.press(screen.getByRole("button", { name: "Post" }));

    expect(choosePhotos).toHaveBeenCalledWith(4);
    expect(createPost).toHaveBeenCalledWith("o-1", {
      body: "Look at this",
      photoIds: ["f-1"],
      links: [],
    });
    expect(mockBack).toHaveBeenCalled();
  });

  it("stops offering photos at 4 and links at 3", async () => {
    getPost.mockResolvedValue(
      post({
        actions: ["edit", "delete"],
        photos: ["a", "b", "c", "d"].map((id) => ({ storedFileId: id, url: null })),
        links: ["1", "2", "3"].map((id) => ({ id, kind: "planting" as const, locked: true })),
      }),
    );
    await render(<EditPostScreen postId="p-1" />);

    expect(await screen.findByText("4/4")).toBeTruthy();
    expect(screen.getByText("3/3")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Choose photos" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Link a planting, observation, or harvest" }),
    ).toBeNull();
  });

  it("sends only what changed when editing", async () => {
    getPost.mockResolvedValue(
      post({
        photos: [
          { storedFileId: "a", url: null },
          { storedFileId: "b", url: null },
        ],
      }),
    );
    updatePost.mockResolvedValue(post());
    await render(<EditPostScreen postId="p-1" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Remove photo 1" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    expect(updatePost).toHaveBeenCalledWith("p-1", { photoIds: ["b"] });
  });
});
