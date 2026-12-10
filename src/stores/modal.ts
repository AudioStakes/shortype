export interface ModalStore {
  readonly modalState: {
    readonly isAboutModalVisible: boolean
    readonly isPrivacyModalVisible: boolean
    readonly isToolsAndCategoriesModalVisible: boolean
  }
  readonly showAboutModal: () => void
  readonly hideAboutModal: () => void
  readonly showPrivacyModal: () => void
  readonly hidePrivacyModal: () => void
  readonly showToolsAndCategoriesModal: () => void
  readonly hideToolsAndCategoriesModal: () => void
}

const createModalStore = (
  onChange: () => void = () => undefined,
): ModalStore => {
  const modalState = {
    isAboutModalVisible: false,
    isPrivacyModalVisible: false,
    isToolsAndCategoriesModalVisible: false,
  }

  const showAboutModal = () => {
    modalState.isAboutModalVisible = true
    onChange()
  }

  const hideAboutModal = () => {
    modalState.isAboutModalVisible = false
    onChange()
  }

  const showPrivacyModal = () => {
    modalState.isPrivacyModalVisible = true
    onChange()
  }

  const hidePrivacyModal = () => {
    modalState.isPrivacyModalVisible = false
    onChange()
  }

  const showToolsAndCategoriesModal = () => {
    modalState.isToolsAndCategoriesModalVisible = true
    onChange()
  }

  const hideToolsAndCategoriesModal = () => {
    modalState.isToolsAndCategoriesModalVisible = false
    onChange()
  }

  return {
    modalState,

    showAboutModal,
    hideAboutModal,

    showPrivacyModal,
    hidePrivacyModal,

    showToolsAndCategoriesModal,
    hideToolsAndCategoriesModal,
  }
}

export default createModalStore
